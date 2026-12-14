<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Auth\Models\Membership;
use App\Modules\Businesses\Models\Business;
use App\Modules\Trade\Support\MoneyKinds;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Money accounts (cash, bank, bKash, Nagad), expenses, transfers and adjustments. */
class MoneyTest extends TestCase
{
    use RefreshDatabase;

    private Business $shop;

    private int $number = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->shop = Business::create(['name' => 'Shop A']);
        $user = User::create(['name' => 'Owner', 'phone_e164' => '+8801700000001']);
        Membership::create(['business_id' => $this->shop->id, 'user_id' => $user->id, 'role' => 'owner']);
        Sanctum::actingAs($user);
    }

    private function push(string $table, array $data)
    {
        $data += ['id' => (string) Str::uuid7(), 'series' => 'M', 'number' => ++$this->number, 'doc_date' => '2026-12-19'];

        return $this->postJson('/api/v1/sync/push', ['changes' => [['table' => $table, 'data' => $data]]], ['X-Business-Id' => $this->shop->id]);
    }

    /** Debit minus credit on one ledger account kind, across the whole shop. */
    private function balance(string $kind): int
    {
        return (int) DB::table('ledger_entries')
            ->join('accounts', 'accounts.id', '=', 'ledger_entries.account_id')
            ->where('ledger_entries.business_id', $this->shop->id)->where('accounts.kind', $kind)
            ->sum(DB::raw('ledger_entries.debit - ledger_entries.credit'));
    }

    public function test_money_kinds_match_shared_fixtures(): void
    {
        $f = json_decode(file_get_contents(base_path('../../packages/fixtures/money-kinds.json')), true);
        $this->assertSame($f['accounts'], MoneyKinds::ACCOUNTS);
        $this->assertSame($f['expenseCategories'], MoneyKinds::EXPENSE_CATEGORIES);
    }

    public function test_opening_balance_expense_and_transfer_move_the_right_accounts(): void
    {
        $this->push('money_adjust', ['account' => 'cash', 'total' => 500000, 'note' => 'Opening cash'])->assertJsonPath('results.0.status', 'applied');
        $this->push('expense', ['account' => 'cash', 'total' => 15000, 'category' => 'snacks'])->assertJsonPath('results.0.status', 'applied');
        $this->push('transfer', ['account' => 'cash', 'to_account' => 'bank', 'total' => 200000])->assertJsonPath('results.0.status', 'applied');

        $this->assertSame(500000 - 15000 - 200000, $this->balance('cash'));
        $this->assertSame(200000, $this->balance('bank'));
        $this->assertSame(15000, $this->balance('expense'));
        $this->assertSame(-500000, $this->balance('owner_equity'));
        $this->assertSame(0, (int) DB::table('ledger_entries')->sum(DB::raw('debit - credit')));

        $expense = DB::table('documents')->where('type', 'expense')->first();
        $this->assertSame(['cash', null, 'snacks'], [$expense->account, $expense->to_account, $expense->category]);
    }

    public function test_the_owner_taking_money_out_lowers_the_account(): void
    {
        $this->push('money_adjust', ['account' => 'bkash', 'total' => -30000, 'note' => 'Owner took'])->assertJsonPath('results.0.status', 'applied');
        $this->assertSame(-30000, $this->balance('bkash'));
        $this->assertSame(30000, $this->balance('owner_equity'));
    }

    public function test_a_payment_can_come_in_through_bkash(): void
    {
        $party = (string) Str::uuid7();
        $item = (string) Str::uuid7();
        $this->postJson('/api/v1/sync/push', ['changes' => [
            ['table' => 'items', 'data' => ['id' => $item, 'name' => 'Plug', 'cost' => 1000]],
            ['table' => 'parties', 'data' => ['id' => $party, 'name' => 'Rahim']],
            ['table' => 'sale', 'data' => ['id' => (string) Str::uuid7(), 'series' => 'A', 'number' => 1, 'party_id' => $party, 'doc_date' => '2026-12-19', 'paid' => 0, 'total' => 50000,
                'lines' => [['id' => (string) Str::uuid7(), 'item_id' => $item, 'qty_milli' => 1000, 'rate' => 50000]]]],
        ]], ['X-Business-Id' => $this->shop->id])->assertOk();

        $this->push('payment_in', ['series' => 'R', 'party_id' => $party, 'total' => 20000, 'account' => 'bkash'])->assertJsonPath('results.0.status', 'applied');

        $this->assertSame(20000, $this->balance('bkash'));
        $this->assertSame(0, $this->balance('cash'));
        $this->assertSame('bkash', DB::table('documents')->where('type', 'payment_in')->value('account'));
    }

    public function test_cancelling_an_expense_puts_the_money_back(): void
    {
        $id = (string) Str::uuid7();
        $this->push('expense', ['id' => $id, 'account' => 'nagad', 'total' => 8000, 'category' => 'transport']);
        $this->push('reverse', ['series' => 'X', 'target_id' => $id])->assertJsonPath('results.0.status', 'applied');

        $this->assertSame(0, $this->balance('nagad'));
        $this->assertSame(0, $this->balance('expense'));
        $this->assertSame('reversed', DB::table('documents')->where('id', $id)->value('status'));
    }

    public function test_bad_money_memos_are_refused(): void
    {
        $this->push('expense', ['account' => 'cash', 'total' => 100, 'category' => 'holiday'])->assertJsonPath('results.0.code', 'invalid');
        $this->push('expense', ['account' => 'wallet', 'total' => 100, 'category' => 'rent'])->assertJsonPath('results.0.code', 'invalid');
        $this->push('transfer', ['account' => 'cash', 'to_account' => 'cash', 'total' => 100])->assertJsonPath('results.0.code', 'invalid');
        $this->push('money_adjust', ['account' => 'cash', 'total' => 0])->assertJsonPath('results.0.code', 'invalid');
        $this->assertSame(0, DB::table('documents')->count());
    }
}
