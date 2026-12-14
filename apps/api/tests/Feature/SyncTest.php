<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Auth\Models\Membership;
use App\Modules\Businesses\Models\Business;
use App\Modules\Trade\Support\Money;
use App\Modules\Trade\Support\SaleTotals;
use App\Modules\Trade\Support\SaleTotalsRefused;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SyncTest extends TestCase
{
    use RefreshDatabase;

    private Business $shop;
    private string $item;
    private string $party;

    protected function setUp(): void
    {
        parent::setUp();

        $this->shop = Business::create(['name' => 'Shop A']);
        $this->actAsMemberOf($this->shop);
        $this->item = (string) Str::uuid7();
        $this->party = (string) Str::uuid7();

        $this->push([
            ['table' => 'items', 'data' => ['id' => $this->item, 'name' => 'Clutch plate', 'cost' => 20000]],
            ['table' => 'parties', 'data' => ['id' => $this->party, 'name' => 'Rahim Mechanic']],
        ])->assertOk();
    }

    private function actAsMemberOf(Business $business): User
    {
        $user = User::create(['name' => 'Owner', 'phone_e164' => '+88017'.random_int(10000000, 99999999)]);
        Membership::create(['business_id' => $business->id, 'user_id' => $user->id, 'role' => 'owner']);
        Sanctum::actingAs($user);

        return $user;
    }

    private function push(array $changes, ?Business $as = null)
    {
        return $this->postJson('/api/v1/sync/push', ['changes' => $changes], ['X-Business-Id' => ($as ?? $this->shop)->id]);
    }

    private function sale(array $overrides = []): array
    {
        return ['table' => 'sale', 'data' => $overrides + [
            'id' => (string) Str::uuid7(), 'series' => 'A', 'number' => 1, 'party_id' => $this->party,
            'doc_date' => '2026-12-13', 'paid' => 30000, 'total' => 87500,
            'lines' => [['id' => (string) Str::uuid7(), 'item_id' => $this->item, 'qty_milli' => 2500, 'rate' => 35000]],
        ]];
    }

    public function test_line_amount_matches_shared_fixtures(): void
    {
        $cases = json_decode(file_get_contents(base_path('../../packages/fixtures/line-amount.json')), true);
        $this->assertNotEmpty($cases);
        foreach ($cases as $c) {
            $this->assertSame($c['expected'], Money::lineAmount($c['qtyMilli'], $c['rate']), json_encode($c));
        }
    }

    public function test_sale_totals_match_shared_fixtures(): void
    {
        $cases = json_decode(file_get_contents(base_path('../../packages/fixtures/sale-totals.json')), true);
        $this->assertNotEmpty($cases);
        foreach ($cases as $c) {
            $lines = array_map(fn ($l) => ['qty_milli' => $l['qtyMilli'], 'rate' => $l['rate'], 'discount' => $l['discount']], $c['lines']);
            try {
                $t = SaleTotals::compute($lines, $c['discount'], $c['paid'], $c['hasParty']);
                $this->assertArrayNotHasKey('error', $c, $c['name']);
                $this->assertSame($c['expected'], ['subtotal' => $t->subtotal, 'total' => $t->total, 'due' => $t->due], $c['name']);
            } catch (SaleTotalsRefused $e) {
                $this->assertSame($c['error'] ?? 'no error expected', $e->getMessage(), $c['name']);
            }
        }
    }

    public function test_sale_posts_balanced_ledger_stock_and_party_balance(): void
    {
        $this->push([$this->sale()])->assertOk()->assertJsonPath('results.0.status', 'applied');

        $this->assertSame(
            (int) DB::table('ledger_entries')->sum('debit'),
            (int) DB::table('ledger_entries')->sum('credit'),
        );
        $this->assertSame(-2500, (int) DB::table('item_stock')->where('item_id', $this->item)->value('qty_milli'));
        $this->assertSame(-2500, (int) DB::table('stock_movements')->sum('qty_milli'));
        $this->assertSame(57500, (int) DB::table('parties')->where('id', $this->party)->value('balance'));
        $this->assertSame(87500, (int) DB::table('ledger_entries')->sum('credit') - 50000); // sales 87500 + stock 50000 credits
    }

    public function test_replaying_a_push_does_not_double_post(): void
    {
        $sale = $this->sale();
        $this->push([$sale]);
        $this->push([$sale])->assertJsonPath('results.0.status', 'already_applied');

        $this->assertSame(1, DB::table('documents')->count());
        $this->assertSame(-2500, (int) DB::table('item_stock')->value('qty_milli'));
    }

    public function test_server_rejects_wrong_totals_and_missing_party_for_due(): void
    {
        $this->push([$this->sale(['total' => 1])])->assertJsonPath('results.0.code', 'totals_mismatch');
        $this->push([$this->sale(['party_id' => null, 'number' => 2])])->assertJsonPath('results.0.code', 'party_required_for_due');
        $this->assertSame(0, DB::table('documents')->count());
    }

    public function test_payment_reduces_the_party_due(): void
    {
        $this->push([$this->sale()]);
        $this->push([['table' => 'payment_in', 'data' => [
            'id' => (string) Str::uuid7(), 'series' => 'R', 'number' => 1, 'party_id' => $this->party,
            'doc_date' => '2026-12-14', 'total' => 20000,
        ]]])->assertJsonPath('results.0.status', 'applied');

        $this->assertSame(37500, (int) DB::table('parties')->where('id', $this->party)->value('balance'));
        $this->assertSame(
            (int) DB::table('ledger_entries')->sum('debit'),
            (int) DB::table('ledger_entries')->sum('credit'),
        );
    }

    private function purchase(array $overrides = []): array
    {
        return ['table' => 'purchase', 'data' => $overrides + [
            'id' => (string) Str::uuid7(), 'series' => 'P', 'number' => 1, 'party_id' => $this->party,
            'doc_date' => '2026-12-14', 'paid' => 100000, 'total' => 200000,
            'lines' => [['id' => (string) Str::uuid7(), 'item_id' => $this->item, 'qty_milli' => 10000, 'rate' => 20000]],
        ]];
    }

    public function test_purchase_adds_stock_sets_cost_and_records_what_is_owed(): void
    {
        $this->push([$this->purchase(['lines' => [[
            'id' => (string) Str::uuid7(), 'item_id' => $this->item, 'qty_milli' => 10000, 'rate' => 21000,
        ]], 'total' => 210000]) ])->assertJsonPath('results.0.status', 'applied');

        $this->assertSame(10000, (int) DB::table('item_stock')->where('item_id', $this->item)->value('qty_milli'));
        $this->assertSame(21000, (int) DB::table('items')->where('id', $this->item)->value('cost'));
        // paid 100000 of 210000: the shop owes the supplier 110000, shown as a negative balance
        $this->assertSame(-110000, (int) DB::table('parties')->where('id', $this->party)->value('balance'));
        $this->assertSame(
            (int) DB::table('ledger_entries')->sum('debit'),
            (int) DB::table('ledger_entries')->sum('credit'),
        );
        $this->assertSame(
            110000,
            (int) DB::table('ledger_entries')
                ->join('accounts', 'accounts.id', '=', 'ledger_entries.account_id')
                ->where('accounts.kind', 'payable')->sum('credit'),
        );
    }

    public function test_paying_a_supplier_reduces_what_the_shop_owes(): void
    {
        $this->push([$this->purchase()]); // total 200000, paid 100000: owes 100000
        $this->push([['table' => 'payment_out', 'data' => [
            'id' => (string) Str::uuid7(), 'series' => 'S', 'number' => 1, 'party_id' => $this->party,
            'doc_date' => '2026-12-15', 'total' => 40000,
        ]]])->assertJsonPath('results.0.status', 'applied');

        $this->assertSame(-60000, (int) DB::table('parties')->where('id', $this->party)->value('balance'));
        $this->assertSame(
            (int) DB::table('ledger_entries')->sum('debit'),
            (int) DB::table('ledger_entries')->sum('credit'),
        );
        // payable: credited 100000 by the purchase, debited 40000 by the payment
        $payable = DB::table('ledger_entries')->join('accounts', 'accounts.id', '=', 'ledger_entries.account_id')
            ->where('accounts.kind', 'payable');
        $this->assertSame(60000, (int) $payable->sum('credit') - (int) (clone $payable)->sum('debit'));
    }

    private function adjust(int $qtyMilli, array $overrides = []): array
    {
        return ['table' => 'stock_adjust', 'data' => $overrides + [
            'id' => (string) Str::uuid7(), 'series' => 'J', 'number' => 1, 'doc_date' => '2026-12-16',
            'lines' => [['id' => (string) Str::uuid7(), 'item_id' => $this->item, 'qty_milli' => $qtyMilli]],
        ]];
    }

    public function test_stock_count_loss_moves_stock_and_posts_a_balanced_loss(): void
    {
        $this->push([$this->purchase(['paid' => 200000])]); // 10 in stock at cost 20000
        $this->push([$this->adjust(-2000)])->assertJsonPath('results.0.status', 'applied');

        $this->assertSame(8000, (int) DB::table('item_stock')->where('item_id', $this->item)->value('qty_milli'));
        $this->assertSame(
            (int) DB::table('ledger_entries')->sum('debit'),
            (int) DB::table('ledger_entries')->sum('credit'),
        );
        // 2 pieces at 20000 each lost: stock_adjustment debited 40000
        $loss = DB::table('ledger_entries')->join('accounts', 'accounts.id', '=', 'ledger_entries.account_id')
            ->where('accounts.kind', 'stock_adjustment');
        $this->assertSame(40000, (int) $loss->sum('debit'));
    }

    public function test_stock_count_gain_and_replay(): void
    {
        $adjust = $this->adjust(3000);
        $this->push([$adjust])->assertJsonPath('results.0.status', 'applied');
        $this->push([$adjust])->assertJsonPath('results.0.status', 'already_applied');

        $this->assertSame(3000, (int) DB::table('item_stock')->where('item_id', $this->item)->value('qty_milli'));
        $this->assertSame(1, DB::table('documents')->where('type', 'stock_adjustment')->count());
        $this->assertSame(
            (int) DB::table('ledger_entries')->sum('debit'),
            (int) DB::table('ledger_entries')->sum('credit'),
        );
    }

    public function test_stock_count_rejects_zero_difference_and_unknown_items(): void
    {
        $this->push([$this->adjust(0)])->assertJsonPath('results.0.code', 'invalid');
        $this->push([$this->adjust(1000, ['lines' => [[
            'id' => (string) Str::uuid7(), 'item_id' => (string) Str::uuid7(), 'qty_milli' => 1000,
        ]]])])->assertJsonPath('results.0.code', 'unknown_item');
        $this->assertSame(0, DB::table('documents')->where('type', 'stock_adjustment')->count());
    }

    public function test_hiding_an_item_keeps_it_and_lets_old_phones_still_sell_it(): void
    {
        $this->push([['table' => 'items', 'data' => ['id' => $this->item, 'name' => 'Clutch plate', 'deleted' => true]]])
            ->assertJsonPath('results.0.status', 'applied');
        $this->assertNotNull(DB::table('items')->where('id', $this->item)->value('deleted_at'));
        $this->assertSame(1, DB::table('items')->where('id', $this->item)->count()); // never erased

        // another phone had queued a sale before it learned the item was hidden: still accepted
        $this->push([$this->sale()])->assertJsonPath('results.0.status', 'applied');
        $this->push([$this->purchase(['paid' => 200000])])->assertJsonPath('results.0.status', 'applied');

        // an edit that does not mention `deleted` leaves it hidden
        $this->push([['table' => 'items', 'data' => ['id' => $this->item, 'name' => 'Clutch plate 2']]]);
        $this->assertNotNull(DB::table('items')->where('id', $this->item)->value('deleted_at'));

        $this->push([['table' => 'items', 'data' => ['id' => $this->item, 'name' => 'Clutch plate 2', 'deleted' => false]]]);
        $this->assertNull(DB::table('items')->where('id', $this->item)->value('deleted_at'));
    }

    private function payment(string $table, int $amount, int $number = 1): array
    {
        return ['table' => $table, 'data' => [
            'id' => (string) Str::uuid7(), 'series' => $table === 'payment_in' ? 'R' : 'S', 'number' => $number,
            'party_id' => $this->party, 'doc_date' => '2026-12-17', 'total' => $amount,
        ]];
    }

    public function test_a_customer_cannot_pay_back_more_than_they_owe(): void
    {
        $this->push([$this->sale()]); // owes 57500
        $this->push([$this->payment('payment_in', 57501)])->assertJsonPath('results.0.code', 'overpaid');
        $this->assertSame(57500, (int) DB::table('parties')->where('id', $this->party)->value('balance'));
        $this->push([$this->payment('payment_in', 57500)])->assertJsonPath('results.0.status', 'applied');
        $this->assertSame(0, (int) DB::table('parties')->where('id', $this->party)->value('balance'));
        // nothing owed any more: even one poisha is too much
        $this->push([$this->payment('payment_in', 1, 2)])->assertJsonPath('results.0.code', 'overpaid');
    }

    public function test_a_customer_with_no_due_cannot_pay_and_a_supplier_cannot_be_collected_from(): void
    {
        $this->push([$this->payment('payment_in', 100)])->assertJsonPath('results.0.code', 'overpaid');
        $this->push([$this->purchase()]); // shop now owes this party 100000
        $this->push([$this->payment('payment_in', 100, 2)])->assertJsonPath('results.0.code', 'overpaid');
        $this->assertSame(-100000, (int) DB::table('parties')->where('id', $this->party)->value('balance'));
    }

    public function test_the_shop_cannot_pay_a_supplier_more_than_it_owes(): void
    {
        $this->push([$this->payment('payment_out', 100)])->assertJsonPath('results.0.code', 'overpaid'); // owes nothing yet
        $this->push([$this->purchase()]); // owes 100000
        $this->push([$this->payment('payment_out', 100001, 2)])->assertJsonPath('results.0.code', 'overpaid');
        $this->push([$this->payment('payment_out', 100000, 3)])->assertJsonPath('results.0.status', 'applied');
        $this->assertSame(0, (int) DB::table('parties')->where('id', $this->party)->value('balance'));
        $this->assertSame(0, DB::table('documents')->whereIn('type', ['payment_in'])->count());
    }

    private function reversal(string $targetId, int $number = 1, array $overrides = []): array
    {
        return ['table' => 'reverse', 'data' => $overrides + [
            'id' => (string) Str::uuid7(), 'series' => 'X', 'number' => $number, 'doc_date' => '2026-12-18',
            'target_id' => $targetId,
        ]];
    }

    private function snapshot(): array
    {
        return [
            'stock' => (int) DB::table('item_stock')->where('item_id', $this->item)->value('qty_milli'),
            'balance' => (int) DB::table('parties')->where('id', $this->party)->value('balance'),
        ];
    }

    public function test_reversing_a_sale_puts_stock_balance_and_ledger_back_and_keeps_the_memo(): void
    {
        $sale = $this->sale();
        $before = $this->snapshot();
        $this->push([$sale]);
        $this->assertNotSame($before, $this->snapshot());

        $this->push([$this->reversal($sale['data']['id'])])->assertJsonPath('results.0.status', 'applied');

        $this->assertSame($before, $this->snapshot());
        $this->assertSame('reversed', DB::table('documents')->where('id', $sale['data']['id'])->value('status')); // kept
        $this->assertSame(2, DB::table('documents')->count()); // sale + reversal memo, nothing erased
        $this->assertSame(
            (int) DB::table('ledger_entries')->sum('debit'),
            (int) DB::table('ledger_entries')->sum('credit'),
        );
        // every account nets to zero
        $perAccount = DB::table('ledger_entries')->selectRaw('account_id, SUM(debit) - SUM(credit) AS net')->groupBy('account_id')->pluck('net');
        $this->assertTrue($perAccount->every(fn ($n) => (int) $n === 0));
    }

    public function test_reversing_each_kind_of_memo_restores_the_figures(): void
    {
        $this->push([$this->sale()]);
        $before = $this->snapshot();

        // Rahim owes 57500 from the sale: collect 10000 first (leaving 47500), then buy on credit from the same
        // party (shop now owes 52500 net), pay 40000 of that, and count 2 pieces missing.
        $payIn = $this->payment('payment_in', 10000);
        $purchase = $this->purchase();
        $pay = $this->payment('payment_out', 40000);
        $adjust = $this->adjust(-2000, ['number' => 5]);
        foreach ([$payIn, $purchase, $pay, $adjust] as $memo) {
            $this->push([$memo])->assertJsonPath('results.0.status', 'applied');
        }

        $n = 1;
        foreach ([$pay, $adjust, $payIn, $purchase] as $memo) {
            $this->push([$this->reversal($memo['data']['id'], $n++)])->assertJsonPath('results.0.status', 'applied');
        }

        $this->assertSame($before, $this->snapshot());
        $perAccount = DB::table('ledger_entries')->selectRaw('SUM(debit) AS d, SUM(credit) AS c')->first();
        $this->assertSame((int) $perAccount->d, (int) $perAccount->c);
    }

    public function test_a_memo_can_be_reversed_only_once_and_reversals_cannot_be_reversed(): void
    {
        $sale = $this->sale();
        $this->push([$sale]);
        $first = $this->reversal($sale['data']['id'], 1);
        $this->push([$first])->assertJsonPath('results.0.status', 'applied');

        $this->push([$this->reversal($sale['data']['id'], 2)])->assertJsonPath('results.0.code', 'already_reversed');
        $this->push([$this->reversal($first['data']['id'], 3)])->assertJsonPath('results.0.code', 'not_reversible');
        $this->push([$this->reversal((string) Str::uuid7(), 4)])->assertJsonPath('results.0.code', 'unknown_document');
        $this->push([$first])->assertJsonPath('results.0.status', 'already_applied'); // replay is harmless
        $this->assertSame(2, DB::table('documents')->count());
    }

    public function test_one_shop_cannot_reverse_anothers_memo(): void
    {
        $sale = $this->sale();
        $this->push([$sale]);

        $other = Business::create(['name' => 'Shop B']);
        $this->actAsMemberOf($other);
        $this->push([$this->reversal($sale['data']['id'])], $other)->assertJsonPath('results.0.code', 'unknown_document');
        $this->assertSame('posted', DB::table('documents')->where('id', $sale['data']['id'])->value('status'));
    }

    public function test_purchase_is_checked_like_a_sale(): void
    {
        $this->push([$this->purchase(['total' => 1])])->assertJsonPath('results.0.code', 'totals_mismatch');
        $this->push([$this->purchase(['paid' => 200001])])->assertJsonPath('results.0.code', 'overpaid');
        $this->push([$this->purchase(['party_id' => null])])->assertJsonPath('results.0.code', 'party_required_for_due');
        $this->push([$this->purchase(['party_id' => null, 'paid' => 200000])])->assertJsonPath('results.0.status', 'applied');
        $this->assertSame(1, DB::table('documents')->where('type', 'purchase')->count());
    }

    public function test_replaying_a_purchase_does_not_add_stock_twice(): void
    {
        $p = $this->purchase();
        $this->push([$p]);
        $this->push([$p])->assertJsonPath('results.0.status', 'already_applied');
        $this->assertSame(10000, (int) DB::table('item_stock')->value('qty_milli'));
    }

    public function test_one_business_cannot_touch_anothers_rows(): void
    {
        $other = Business::create(['name' => 'Shop B']);
        $this->actAsMemberOf($other);

        $this->push([['table' => 'items', 'data' => ['id' => $this->item, 'name' => 'Stolen']]], $other)
            ->assertJsonPath('results.0.code', 'forbidden');
        $this->assertSame('Clutch plate', DB::table('items')->where('id', $this->item)->value('name'));

        $this->getJson('/api/v1/sync/pull', ['X-Business-Id' => $other->id])
            ->assertOk()->assertJsonCount(0, 'changes.items');
    }

    public function test_non_members_and_guests_are_refused(): void
    {
        $other = Business::create(['name' => 'Shop B']);
        $this->push([$this->sale()], $other)->assertForbidden(); // signed in, but not a member of Shop B
        $this->assertSame(0, DB::table('documents')->count());
    }

    public function test_pull_returns_changes_after_the_cursor(): void
    {
        $this->push([$this->sale()]);
        $headers = ['X-Business-Id' => $this->shop->id];

        $first = $this->getJson('/api/v1/sync/pull', $headers)->assertOk();
        $first->assertJsonCount(1, 'changes.items')->assertJsonCount(1, 'changes.documents')
            ->assertJsonCount(1, 'changes.document_lines')->assertJsonCount(1, 'changes.item_stock')
            ->assertJsonPath('changes.item_stock.0.qty_milli', -2500)->assertJsonPath('has_more', false);
        $cursor = $first->json('cursor');
        $this->assertSame(3, $cursor);

        $this->getJson("/api/v1/sync/pull?cursor={$cursor}", $headers)->assertOk()
            ->assertJsonCount(0, 'changes.documents')->assertJsonPath('cursor', $cursor);
    }
}
