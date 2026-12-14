<?php

namespace App\Modules\Sync\Services;

use App\Modules\Sync\Exceptions\SyncRejected;
use App\Modules\Trade\Models\Account;
use App\Modules\Trade\Models\Document;
use App\Modules\Trade\Models\DocumentLine;
use App\Modules\Trade\Models\Item;
use App\Modules\Trade\Models\Party;
use App\Modules\Trade\Support\Allocation;
use App\Modules\Trade\Support\Money;
use App\Modules\Trade\Support\MoneyKinds;
use App\Modules\Trade\Support\SaleTotals;
use App\Modules\Trade\Support\SaleTotalsRefused;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Applies one pushed change inside one transaction. The business's change counter is locked first,
 * so a business's writes commit in counter order and pulls stay exact.
 */
class ApplyChange
{
    /** @return array{id: string, table: string, status: string, code?: string} */
    public function handle(string $businessId, array $change): array
    {
        $table = $change['table'];
        $data = $change['data'];
        $id = $data['id'];

        try {
            $status = DB::transaction(function () use ($businessId, $table, $data) {
                $version = $this->nextVersion($businessId);

                return match ($table) {
                    'items' => $this->upsertItem($businessId, $version, $data),
                    'parties' => $this->upsertParty($businessId, $version, $data),
                    'sale' => $this->postSale($businessId, $version, $data),
                    'payment_in' => $this->postPaymentIn($businessId, $version, $data),
                    'purchase' => $this->postPurchase($businessId, $version, $data),
                    'payment_out' => $this->postPaymentOut($businessId, $version, $data),
                    'stock_adjust' => $this->postStockAdjust($businessId, $version, $data),
                    'reverse' => $this->postReverse($businessId, $version, $data),
                    'expense' => $this->postExpense($businessId, $version, $data),
                    'transfer' => $this->postTransfer($businessId, $version, $data),
                    'money_adjust' => $this->postMoneyAdjust($businessId, $version, $data),
                };
            });
        } catch (SyncRejected $e) {
            return array_filter(
                ['id' => $id, 'table' => $table, 'status' => 'rejected', 'code' => $e->errorCode, 'fields' => $e->details],
            );
        }

        return ['id' => $id, 'table' => $table, 'status' => $status];
    }

    private function nextVersion(string $businessId): int
    {
        DB::table('sync_counters')->insertOrIgnore(['business_id' => $businessId, 'counter' => 0]);
        $row = DB::table('sync_counters')->where('business_id', $businessId)->lockForUpdate()->first();
        $next = $row->counter + 1;
        DB::table('sync_counters')->where('business_id', $businessId)->update(['counter' => $next]);

        return $next;
    }

    private function validate(array $data, array $rules): array
    {
        $v = Validator::make($data, $rules);
        if ($v->fails()) {
            throw new SyncRejected('invalid', $v->errors()->toArray());
        }

        return $v->validated();
    }

    private function upsertItem(string $businessId, int $version, array $data): string
    {
        $d = $this->validate($data, [
            'id' => ['required', 'uuid'], 'name' => ['required', 'string', 'max:255'],
            'code' => ['nullable', 'string', 'max:100'], 'unit' => ['nullable', 'string', 'max:20'],
            'cost' => ['nullable', 'integer', 'min:0'], 'price' => ['nullable', 'integer', 'min:0'],
            'deleted' => ['nullable', 'boolean'],
        ]);

        $item = Item::withTrashed()->find($d['id']);
        $this->guardOwnership($item, $businessId);

        // Items are hidden, never erased: their sales and stock history must stay readable.
        $hide = $d['deleted'] ?? null;
        unset($d['deleted']);

        $item ??= new Item(['id' => $d['id']]);
        $item->forceFill(['business_id' => $businessId, 'version' => $version] + $d);
        if ($hide !== null) {
            $item->deleted_at = $hide ? ($item->deleted_at ?? now()) : null;
        }
        $item->save();

        return 'applied'; // last write wins, field by field; the activity log keeps history later
    }

    private function upsertParty(string $businessId, int $version, array $data): string
    {
        $d = $this->validate($data, [
            'id' => ['required', 'uuid'], 'name' => ['required', 'string', 'max:255'],
            'phone_e164' => ['nullable', 'string', 'max:20'], 'kind' => ['nullable', 'string', 'max:20'],
        ]);

        $party = Party::withTrashed()->find($d['id']);
        $this->guardOwnership($party, $businessId);

        $party ??= new Party(['id' => $d['id']]);
        $party->forceFill(['business_id' => $businessId, 'version' => $version] + $d)->save();

        return 'applied';
    }

    private function postSale(string $businessId, int $version, array $data): string
    {
        $d = $this->validate($data, [
            'id' => ['required', 'uuid'], 'series' => ['required', 'string', 'max:20'],
            'number' => ['required', 'integer', 'min:1'], 'party_id' => ['nullable', 'uuid'],
            'doc_date' => ['required', 'date'], 'discount' => ['nullable', 'integer', 'min:0'],
            'paid' => ['required', 'integer', 'min:0'], 'total' => ['required', 'integer', 'min:0'],
            'lines' => ['required', 'array', 'min:1', 'max:500'],
            'lines.*.id' => ['required', 'uuid'], 'lines.*.item_id' => ['required', 'uuid'],
            'lines.*.qty_milli' => ['required', 'integer', 'min:1'], 'lines.*.rate' => ['required', 'integer', 'min:0'],
            'lines.*.discount' => ['nullable', 'integer', 'min:0'],
        ]);

        if ($this->alreadyApplied($businessId, $d['id'])) {
            return 'already_applied';
        }
        $this->guardNumber($businessId, $d);

        $party = $this->partyFor($businessId, $d['party_id'] ?? null);
        $items = Item::withTrashed()->where('business_id', $businessId)
            ->whereIn('id', collect($d['lines'])->pluck('item_id')->unique())->get()->keyBy('id');

        foreach ($d['lines'] as $line) {
            $items[$line['item_id']] ?? throw new SyncRejected('unknown_item');
        }

        $discount = $d['discount'] ?? 0;
        try {
            $totals = SaleTotals::compute($d['lines'], $discount, $d['paid'], $party !== null);
        } catch (SaleTotalsRefused $e) {
            // The codes the phones already know how to show.
            throw new SyncRejected(match ($e->getMessage()) {
                'line_negative' => 'invalid',
                'total_negative' => 'totals_mismatch',
                'overpaid' => 'overpaid',
                'party_required' => 'party_required_for_due',
            });
        }
        if ($totals->total !== $d['total']) {
            throw new SyncRejected('totals_mismatch');
        }
        $subtotal = $totals->subtotal;
        $total = $totals->total;
        $due = $totals->due;

        $cogs = 0;
        $lineRows = [];
        foreach ($d['lines'] as $i => $line) {
            $item = $items[$line['item_id']];
            $cogs += Money::lineAmount($line['qty_milli'], $item->cost);
            $lineRows[] = $line + ['amount' => $totals->lineAmounts[$i], 'unit_cost' => $item->cost];
        }

        $doc = new Document(['id' => $d['id']]);
        $doc->forceFill([
            'business_id' => $businessId, 'type' => 'sale', 'series' => $d['series'], 'number' => $d['number'],
            'party_id' => $party?->id, 'doc_date' => $d['doc_date'], 'subtotal' => $subtotal,
            'discount' => $discount, 'total' => $total, 'paid' => $d['paid'], 'version' => $version,
        ])->save();

        $now = now();
        foreach ($lineRows as $row) {
            DocumentLine::forceCreate([
                'id' => $row['id'], 'business_id' => $businessId, 'document_id' => $doc->id,
                'item_id' => $row['item_id'], 'qty_milli' => $row['qty_milli'], 'rate' => $row['rate'],
                'discount' => $row['discount'] ?? 0, 'amount' => $row['amount'],
                'unit_cost' => $row['unit_cost'], 'version' => $version,
            ]);
            DB::table('stock_movements')->insert([
                'business_id' => $businessId, 'item_id' => $row['item_id'], 'qty_milli' => -$row['qty_milli'],
                'unit_cost' => $row['unit_cost'], 'document_line_id' => $row['id'], 'moved_at' => $now,
            ]);
            $this->moveStock($businessId, $row['item_id'], -$row['qty_milli'], $version);
        }

        $this->post($businessId, $doc->id, $party?->id, $now, [
            ['cash', $d['paid'], 0], ['receivable', $due, 0], ['sales', 0, $total],
            ['cost_of_goods', $cogs, 0], ['stock', 0, $cogs],
        ]);

        if ($due > 0) {
            $party->forceFill(['balance' => $party->balance + $due, 'version' => $version])->save();
        }

        $this->outbox($businessId, 'document.posted', ['id' => $doc->id, 'type' => 'sale']);

        return 'applied';
    }

    /**
     * Stock bought from a supplier. Stock goes up at the buying price, the part paid now leaves cash and
     * the rest becomes a payable: the supplier's balance goes down (negative means the shop owes them).
     * Each item's cost becomes the latest buying price.
     */
    private function postPurchase(string $businessId, int $version, array $data): string
    {
        $d = $this->validate($data, [
            'id' => ['required', 'uuid'], 'series' => ['required', 'string', 'max:20'],
            'number' => ['required', 'integer', 'min:1'], 'party_id' => ['nullable', 'uuid'],
            'doc_date' => ['required', 'date'], 'paid' => ['required', 'integer', 'min:0'],
            'total' => ['required', 'integer', 'min:0'],
            'lines' => ['required', 'array', 'min:1', 'max:500'],
            'lines.*.id' => ['required', 'uuid'], 'lines.*.item_id' => ['required', 'uuid'],
            'lines.*.qty_milli' => ['required', 'integer', 'min:1'], 'lines.*.rate' => ['required', 'integer', 'min:0'],
        ]);

        if ($this->alreadyApplied($businessId, $d['id'])) {
            return 'already_applied';
        }
        $this->guardNumber($businessId, $d);

        $party = $this->partyFor($businessId, $d['party_id'] ?? null);
        $items = Item::withTrashed()->where('business_id', $businessId)
            ->whereIn('id', collect($d['lines'])->pluck('item_id')->unique())->get()->keyBy('id');

        $total = 0;
        foreach ($d['lines'] as $line) {
            if (! isset($items[$line['item_id']])) {
                throw new SyncRejected('unknown_item');
            }
            $total += Money::lineAmount($line['qty_milli'], $line['rate']);
        }
        if ($total !== $d['total']) {
            throw new SyncRejected('totals_mismatch');
        }
        if ($d['paid'] > $total) {
            throw new SyncRejected('overpaid');
        }
        $due = $total - $d['paid'];
        if ($due > 0 && $party === null) {
            throw new SyncRejected('party_required_for_due');
        }

        $doc = new Document(['id' => $d['id']]);
        $doc->forceFill([
            'business_id' => $businessId, 'type' => 'purchase', 'series' => $d['series'], 'number' => $d['number'],
            'party_id' => $party?->id, 'doc_date' => $d['doc_date'], 'subtotal' => $total,
            'discount' => 0, 'total' => $total, 'paid' => $d['paid'], 'version' => $version,
        ])->save();

        $now = now();
        foreach ($d['lines'] as $line) {
            $amount = Money::lineAmount($line['qty_milli'], $line['rate']);
            DocumentLine::forceCreate([
                'id' => $line['id'], 'business_id' => $businessId, 'document_id' => $doc->id,
                'item_id' => $line['item_id'], 'qty_milli' => $line['qty_milli'], 'rate' => $line['rate'],
                'discount' => 0, 'amount' => $amount, 'unit_cost' => $line['rate'], 'version' => $version,
            ]);
            DB::table('stock_movements')->insert([
                'business_id' => $businessId, 'item_id' => $line['item_id'], 'qty_milli' => $line['qty_milli'],
                'unit_cost' => $line['rate'], 'document_line_id' => $line['id'], 'moved_at' => $now,
            ]);
            $this->moveStock($businessId, $line['item_id'], $line['qty_milli'], $version);
            $items[$line['item_id']]->forceFill(['cost' => $line['rate'], 'version' => $version])->save();
        }

        $this->post($businessId, $doc->id, $party?->id, $now, [
            ['stock', $total, 0], ['cash', 0, $d['paid']], ['payable', 0, $due],
        ]);

        if ($due > 0) {
            $party->forceFill(['balance' => $party->balance - $due, 'version' => $version])->save();
        }

        $this->outbox($businessId, 'document.posted', ['id' => $doc->id, 'type' => 'purchase']);

        return 'applied';
    }

    /**
     * A stock count. Each line carries the difference the shopkeeper found (counted minus what the phone showed),
     * not the counted total, so sales that happened elsewhere in between stay correct. Stock moves by the
     * difference, valued at the item's current cost, against a stock_adjustment account (a gain or a loss).
     */
    private function postStockAdjust(string $businessId, int $version, array $data): string
    {
        $d = $this->validate($data, [
            'id' => ['required', 'uuid'], 'series' => ['required', 'string', 'max:20'],
            'number' => ['required', 'integer', 'min:1'], 'doc_date' => ['required', 'date'],
            'lines' => ['required', 'array', 'min:1', 'max:500'],
            'lines.*.id' => ['required', 'uuid'], 'lines.*.item_id' => ['required', 'uuid'],
            'lines.*.qty_milli' => ['required', 'integer', 'not_in:0'],
        ]);

        if ($this->alreadyApplied($businessId, $d['id'])) {
            return 'already_applied';
        }
        $this->guardNumber($businessId, $d);

        $items = Item::withTrashed()->where('business_id', $businessId)
            ->whereIn('id', collect($d['lines'])->pluck('item_id')->unique())->get()->keyBy('id');

        $net = 0; // value of stock gained minus stock lost
        $rows = [];
        foreach ($d['lines'] as $line) {
            $item = $items[$line['item_id']] ?? throw new SyncRejected('unknown_item');
            $value = Money::lineAmount(abs($line['qty_milli']), $item->cost) * ($line['qty_milli'] <=> 0);
            $net += $value;
            $rows[] = $line + ['value' => $value, 'cost' => $item->cost];
        }

        $doc = new Document(['id' => $d['id']]);
        $doc->forceFill([
            'business_id' => $businessId, 'type' => 'stock_adjustment', 'series' => $d['series'], 'number' => $d['number'],
            'doc_date' => $d['doc_date'], 'subtotal' => abs($net), 'discount' => 0, 'total' => abs($net), 'paid' => 0,
            'version' => $version,
        ])->save();

        $now = now();
        foreach ($rows as $row) {
            DocumentLine::forceCreate([
                'id' => $row['id'], 'business_id' => $businessId, 'document_id' => $doc->id,
                'item_id' => $row['item_id'], 'qty_milli' => $row['qty_milli'], 'rate' => $row['cost'],
                'discount' => 0, 'amount' => $row['value'], 'unit_cost' => $row['cost'], 'version' => $version,
            ]);
            DB::table('stock_movements')->insert([
                'business_id' => $businessId, 'item_id' => $row['item_id'], 'qty_milli' => $row['qty_milli'],
                'unit_cost' => $row['cost'], 'document_line_id' => $row['id'], 'moved_at' => $now,
            ]);
            $this->moveStock($businessId, $row['item_id'], $row['qty_milli'], $version);
        }

        if ($net > 0) {
            $this->post($businessId, $doc->id, null, $now, [['stock', $net, 0], ['stock_adjustment', 0, $net]]);
        } elseif ($net < 0) {
            $this->post($businessId, $doc->id, null, $now, [['stock_adjustment', -$net, 0], ['stock', 0, -$net]]);
        }

        $this->outbox($businessId, 'document.posted', ['id' => $doc->id, 'type' => 'stock_adjustment']);

        return 'applied';
    }

    /**
     * Cancels a posted memo without erasing it. A new reversal memo is posted that mirrors everything the
     * original did: every ledger entry swapped debit for credit, every stock movement undone, and the
     * customer's or supplier's balance put back. The original is marked reversed and stays readable.
     * (An item's cost price is not rolled back: costs are the latest buying price, not a history.)
     */
    private function postReverse(string $businessId, int $version, array $data): string
    {
        $d = $this->validate($data, [
            'id' => ['required', 'uuid'], 'series' => ['required', 'string', 'max:20'],
            'number' => ['required', 'integer', 'min:1'], 'doc_date' => ['required', 'date'],
            'target_id' => ['required', 'uuid'],
        ]);

        if ($this->alreadyApplied($businessId, $d['id'])) {
            return 'already_applied';
        }
        $this->guardNumber($businessId, $d);

        $target = Document::where('business_id', $businessId)->find($d['target_id'])
            ?? throw new SyncRejected('unknown_document');
        if (! in_array($target->type, ['sale', 'purchase', 'payment_in', 'payment_out', 'stock_adjustment', 'expense', 'transfer', 'money_adjust'], true)) {
            throw new SyncRejected('not_reversible');
        }
        if ($target->status !== 'posted') {
            throw new SyncRejected('already_reversed');
        }

        $doc = new Document(['id' => $d['id']]);
        $doc->forceFill([
            'business_id' => $businessId, 'type' => 'reversal', 'series' => $d['series'], 'number' => $d['number'],
            'party_id' => $target->party_id, 'doc_date' => $d['doc_date'], 'subtotal' => 0, 'discount' => 0,
            'total' => $target->total, 'paid' => 0, 'reverses_id' => $target->id, 'version' => $version,
        ])->save();

        $now = now();

        // Ledger: swap every entry, so the reversal is balanced because the original was.
        $entries = DB::table('ledger_entries')
            ->join('accounts', 'accounts.id', '=', 'ledger_entries.account_id')
            ->where('ledger_entries.document_id', $target->id)
            ->get(['ledger_entries.account_id', 'ledger_entries.party_id', 'ledger_entries.debit', 'ledger_entries.credit', 'accounts.kind']);

        $balanceChange = 0; // what the original did to the party's balance
        foreach ($entries as $e) {
            DB::table('ledger_entries')->insert([
                'business_id' => $businessId, 'document_id' => $doc->id, 'account_id' => $e->account_id,
                'party_id' => $e->party_id, 'debit' => $e->credit, 'credit' => $e->debit, 'posted_at' => $now,
            ]);
            // A party's balance is positive when they owe the shop, negative when the shop owes them, so on
            // both the receivable and payable accounts it moves by debit minus credit.
            if (in_array($e->kind, ['receivable', 'payable'], true)) {
                $balanceChange += $e->debit - $e->credit;
            }
        }

        // Stock: undo each movement the original made.
        $movements = DB::table('stock_movements')
            ->whereIn('document_line_id', DB::table('document_lines')->where('document_id', $target->id)->pluck('id'))
            ->get();
        foreach ($movements as $m) {
            DB::table('stock_movements')->insert([
                'business_id' => $businessId, 'item_id' => $m->item_id, 'qty_milli' => -$m->qty_milli,
                'unit_cost' => $m->unit_cost, 'document_line_id' => null, 'moved_at' => $now,
            ]);
            $this->moveStock($businessId, $m->item_id, -$m->qty_milli, $version);
        }

        if ($balanceChange !== 0 && $target->party_id !== null) {
            $party = Party::where('business_id', $businessId)->find($target->party_id);
            $party->forceFill(['balance' => $party->balance - $balanceChange, 'version' => $version])->save();
        }

        $target->forceFill(['status' => 'reversed', 'revision' => $target->revision + 1, 'version' => $version])->save();

        $this->outbox($businessId, 'document.reversed', ['id' => $target->id, 'reversal_id' => $doc->id]);

        return 'applied';
    }

    /** Money paid to a supplier against what the shop owes them: the supplier's balance moves back up toward zero. */
    private function postPaymentOut(string $businessId, int $version, array $data): string
    {
        $d = $this->validate($data, [
            'id' => ['required', 'uuid'], 'series' => ['required', 'string', 'max:20'],
            'number' => ['required', 'integer', 'min:1'], 'party_id' => ['required', 'uuid'],
            'doc_date' => ['required', 'date'], 'total' => ['required', 'integer', 'min:1'],
            'account' => ['nullable', Rule::in(MoneyKinds::ACCOUNTS)],
            'allocations' => ['nullable', 'array', 'max:500'],
            'allocations.*.id' => ['required', 'uuid'], 'allocations.*.bill_id' => ['required', 'uuid'],
            'allocations.*.amount' => ['required', 'integer', 'min:1'],
        ]);

        if ($this->alreadyApplied($businessId, $d['id'])) {
            return 'already_applied';
        }
        $this->guardNumber($businessId, $d);
        $party = $this->partyFor($businessId, $d['party_id']);

        // The shop owes a supplier while their balance is negative; it cannot pay more than that.
        if ($d['total'] > max(0, -$party->balance)) {
            throw new SyncRejected('overpaid');
        }

        $doc = new Document(['id' => $d['id']]);
        $doc->forceFill([
            'business_id' => $businessId, 'type' => 'payment_out', 'series' => $d['series'], 'number' => $d['number'],
            'party_id' => $party->id, 'doc_date' => $d['doc_date'], 'total' => $d['total'],
            'paid' => $d['total'], 'account' => $d['account'] ?? 'cash', 'version' => $version,
        ])->save();

        $this->post($businessId, $doc->id, $party->id, now(), [['payable', $d['total'], 0], [$d['account'] ?? 'cash', 0, $d['total']]]);
        $this->allocate($businessId, $version, $doc, 'purchase', $d['allocations'] ?? []);
        $party->forceFill(['balance' => $party->balance + $d['total'], 'version' => $version])->save();

        $this->outbox($businessId, 'document.posted', ['id' => $doc->id, 'type' => 'payment_out']);

        return 'applied';
    }

    private function postPaymentIn(string $businessId, int $version, array $data): string
    {
        $d = $this->validate($data, [
            'id' => ['required', 'uuid'], 'series' => ['required', 'string', 'max:20'],
            'number' => ['required', 'integer', 'min:1'], 'party_id' => ['required', 'uuid'],
            'doc_date' => ['required', 'date'], 'total' => ['required', 'integer', 'min:1'],
            'account' => ['nullable', Rule::in(MoneyKinds::ACCOUNTS)],
            'allocations' => ['nullable', 'array', 'max:500'],
            'allocations.*.id' => ['required', 'uuid'], 'allocations.*.bill_id' => ['required', 'uuid'],
            'allocations.*.amount' => ['required', 'integer', 'min:1'],
        ]);

        if ($this->alreadyApplied($businessId, $d['id'])) {
            return 'already_applied';
        }
        $this->guardNumber($businessId, $d);
        $party = $this->partyFor($businessId, $d['party_id']);

        // A customer owes while their balance is positive; they cannot pay back more than that.
        if ($d['total'] > max(0, $party->balance)) {
            throw new SyncRejected('overpaid');
        }

        $doc = new Document(['id' => $d['id']]);
        $doc->forceFill([
            'business_id' => $businessId, 'type' => 'payment_in', 'series' => $d['series'], 'number' => $d['number'],
            'party_id' => $party->id, 'doc_date' => $d['doc_date'], 'total' => $d['total'],
            'paid' => $d['total'], 'account' => $d['account'] ?? 'cash', 'version' => $version,
        ])->save();

        $now = now();
        $this->post($businessId, $doc->id, $party->id, $now, [[$d['account'] ?? 'cash', $d['total'], 0], ['receivable', 0, $d['total']]]);
        $this->allocate($businessId, $version, $doc, 'sale', $d['allocations'] ?? []);
        $party->forceFill(['balance' => $party->balance - $d['total'], 'version' => $version])->save();

        $this->outbox($businessId, 'document.posted', ['id' => $doc->id, 'type' => 'payment_in']);

        return 'applied';
    }

    /** Money spent on running the shop (rent, salary, tea...), paid from one money account. */
    private function postExpense(string $businessId, int $version, array $data): string
    {
        $d = $this->validate($data, [
            'id' => ['required', 'uuid'], 'series' => ['required', 'string', 'max:20'],
            'number' => ['required', 'integer', 'min:1'], 'doc_date' => ['required', 'date'],
            'total' => ['required', 'integer', 'min:1'],
            'account' => ['required', Rule::in(MoneyKinds::ACCOUNTS)],
            'category' => ['required', Rule::in(MoneyKinds::EXPENSE_CATEGORIES)],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        return $this->postMoneyDocument($businessId, $version, 'expense', $d, [
            ['expense', $d['total'], 0], [$d['account'], 0, $d['total']],
        ]);
    }

    /** Money moved between two of the shop's own accounts, such as cash deposited in the bank. */
    private function postTransfer(string $businessId, int $version, array $data): string
    {
        $d = $this->validate($data, [
            'id' => ['required', 'uuid'], 'series' => ['required', 'string', 'max:20'],
            'number' => ['required', 'integer', 'min:1'], 'doc_date' => ['required', 'date'],
            'total' => ['required', 'integer', 'min:1'],
            'account' => ['required', Rule::in(MoneyKinds::ACCOUNTS)],
            'to_account' => ['required', Rule::in(MoneyKinds::ACCOUNTS), 'different:account'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        return $this->postMoneyDocument($businessId, $version, 'transfer', $d, [
            [$d['to_account'], $d['total'], 0], [$d['account'], 0, $d['total']],
        ]);
    }

    /**
     * Money put into or taken out of an account that is not a sale, purchase or expense: the opening
     * balance, or the owner adding or taking money. A positive total adds money, a negative one removes it.
     */
    private function postMoneyAdjust(string $businessId, int $version, array $data): string
    {
        $d = $this->validate($data, [
            'id' => ['required', 'uuid'], 'series' => ['required', 'string', 'max:20'],
            'number' => ['required', 'integer', 'min:1'], 'doc_date' => ['required', 'date'],
            'total' => ['required', 'integer', 'not_in:0'],
            'account' => ['required', Rule::in(MoneyKinds::ACCOUNTS)],
            'note' => ['nullable', 'string', 'max:200'],
        ]);
        $amount = abs($d['total']);
        $lines = $d['total'] > 0
            ? [[$d['account'], $amount, 0], ['owner_equity', 0, $amount]]
            : [['owner_equity', $amount, 0], [$d['account'], 0, $amount]];

        return $this->postMoneyDocument($businessId, $version, 'money_adjust', $d, $lines);
    }

    /** Saves a memo that moves only money, with no party and no items, and posts its ledger lines. */
    private function postMoneyDocument(string $businessId, int $version, string $type, array $d, array $lines): string
    {
        if ($this->alreadyApplied($businessId, $d['id'])) {
            return 'already_applied';
        }
        $this->guardNumber($businessId, $d);

        $doc = new Document(['id' => $d['id']]);
        $doc->forceFill([
            'business_id' => $businessId, 'type' => $type, 'series' => $d['series'], 'number' => $d['number'],
            'party_id' => null, 'doc_date' => $d['doc_date'], 'total' => $d['total'], 'paid' => 0,
            'account' => $d['account'], 'to_account' => $d['to_account'] ?? null,
            'category' => $d['category'] ?? null, 'note' => $d['note'] ?? null, 'version' => $version,
        ])->save();

        $this->post($businessId, $doc->id, null, now(), $lines);
        $this->outbox($businessId, 'document.posted', ['id' => $doc->id, 'type' => $type]);

        return 'applied';
    }

    /**
     * Matches a payment to the party's open bills (sales for money in, purchases for money out): the bills the
     * device chose first, then the oldest. A chosen bill that is no longer open is skipped, so a payment made
     * on a phone that had not yet heard of another phone's payment still lands; its rows come back on pull.
     */
    private function allocate(string $businessId, int $version, Document $payment, string $billType, array $requested): void
    {
        $billIds = array_unique(array_column($requested, 'bill_id'));
        $known = Document::where('business_id', $businessId)->where('party_id', $payment->party_id)
            ->where('type', $billType)->whereIn('id', $billIds)->count();
        if ($known !== count($billIds)) {
            throw new SyncRejected('invalid', ['allocations' => ['not_this_partys_bill']]);
        }

        $open = DB::table('documents as d')
            ->where('d.business_id', $businessId)->where('d.party_id', $payment->party_id)
            ->where('d.type', $billType)->where('d.status', 'posted')
            ->orderBy('d.doc_date')->orderBy('d.id')
            ->get(['d.id', DB::raw("d.total - d.paid - coalesce((select sum(a.amount) from payment_allocations a
                join documents p on p.id = a.payment_id where a.bill_id = d.id and p.status = 'posted'), 0) as open")])
            ->map(fn ($b) => ['id' => $b->id, 'open' => (int) $b->open])->all();

        $plan = Allocation::plan(
            $open,
            (int) $payment->total,
            array_map(fn ($r) => ['billId' => $r['bill_id'], 'amount' => $r['amount']], $requested),
        );

        // Keep the device's row id for a bill it chose, so its own row is updated rather than doubled.
        $ids = [];
        foreach ($requested as $r) {
            $ids[$r['bill_id']] ??= $r['id'];
        }
        $now = now();
        foreach ($plan as $a) {
            DB::table('payment_allocations')->insert([
                'id' => $ids[$a['billId']] ?? (string) Str::uuid7(), 'business_id' => $businessId,
                'payment_id' => $payment->id, 'bill_id' => $a['billId'], 'amount' => $a['amount'],
                'version' => $version, 'created_at' => $now, 'updated_at' => $now,
            ]);
        }
    }

    private function guardOwnership(?object $row, string $businessId): void
    {
        if ($row !== null && $row->business_id !== $businessId) {
            throw new SyncRejected('forbidden');
        }
    }

    private function alreadyApplied(string $businessId, string $id): bool
    {
        $existing = Document::find($id);
        $this->guardOwnership($existing, $businessId);

        return $existing !== null;
    }

    private function guardNumber(string $businessId, array $d): void
    {
        $taken = Document::where('business_id', $businessId)
            ->where('series', $d['series'])->where('number', $d['number'])->exists();
        if ($taken) {
            throw new SyncRejected('duplicate_number');
        }
    }

    private function partyFor(string $businessId, ?string $partyId): ?Party
    {
        if ($partyId === null) {
            return null;
        }
        $party = Party::where('business_id', $businessId)->find($partyId);

        return $party ?? throw new SyncRejected('unknown_party');
    }

    private function moveStock(string $businessId, string $itemId, int $delta, int $version): void
    {
        DB::table('item_stock')->insertOrIgnore(['business_id' => $businessId, 'item_id' => $itemId, 'qty_milli' => 0]);
        DB::table('item_stock')->where('business_id', $businessId)->where('item_id', $itemId)
            ->update(['qty_milli' => DB::raw('qty_milli + ('.(int) $delta.')'), 'version' => $version]);
    }

    /** @param list<array{0: string, 1: int, 2: int}> $lines  [account kind, debit, credit]; zero lines are skipped */
    private function post(string $businessId, string $documentId, ?string $partyId, $at, array $lines): void
    {
        $debit = array_sum(array_column($lines, 1));
        $credit = array_sum(array_column($lines, 2));
        if ($debit !== $credit) {
            throw new \LogicException('Unbalanced ledger posting');
        }

        foreach ($lines as [$kind, $dr, $cr]) {
            if ($dr === 0 && $cr === 0) {
                continue;
            }
            DB::table('ledger_entries')->insert([
                'business_id' => $businessId, 'document_id' => $documentId,
                'account_id' => $this->account($businessId, $kind)->id,
                'party_id' => in_array($kind, ['receivable', 'payable'], true) ? $partyId : null,
                'debit' => $dr, 'credit' => $cr, 'posted_at' => $at,
            ]);
        }
    }

    private function account(string $businessId, string $kind): Account
    {
        return Account::firstOrCreate(
            ['business_id' => $businessId, 'kind' => $kind],
            ['name' => str_replace('_', ' ', $kind)],
        );
    }

    private function outbox(string $businessId, string $type, array $payload): void
    {
        DB::table('outbox_events')->insert([
            'business_id' => $businessId, 'type' => $type, 'payload' => json_encode($payload),
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
