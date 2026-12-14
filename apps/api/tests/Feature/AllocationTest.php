<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Auth\Models\Membership;
use App\Modules\Businesses\Models\Business;
use App\Modules\Trade\Support\Allocation;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Matching payments to the bills they settle. */
class AllocationTest extends TestCase
{
    use RefreshDatabase;

    private Business $shop;

    private string $party;

    private string $item;

    private int $number = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->shop = Business::create(['name' => 'Shop A']);
        $user = User::create(['name' => 'Owner', 'phone_e164' => '+8801700000002']);
        Membership::create(['business_id' => $this->shop->id, 'user_id' => $user->id, 'role' => 'owner']);
        Sanctum::actingAs($user);
        $this->party = (string) Str::uuid7();
        $this->item = (string) Str::uuid7();
        $this->push([
            ['table' => 'items', 'data' => ['id' => $this->item, 'name' => 'Plug', 'cost' => 100]],
            ['table' => 'parties', 'data' => ['id' => $this->party, 'name' => 'Rahim']],
        ]);
    }

    private function push(array $changes)
    {
        return $this->postJson('/api/v1/sync/push', ['changes' => $changes], ['X-Business-Id' => $this->shop->id])->assertOk();
    }

    /** A credit sale of the given total, nothing paid, on the given day. Returns its id. */
    private function bill(int $total, string $date, ?string $party = null): string
    {
        $id = (string) Str::uuid7();
        $this->push([['table' => 'sale', 'data' => [
            'id' => $id, 'series' => 'A', 'number' => ++$this->number, 'party_id' => $party ?? $this->party, 'doc_date' => $date,
            'paid' => 0, 'total' => $total,
            'lines' => [['id' => (string) Str::uuid7(), 'item_id' => $this->item, 'qty_milli' => 1000, 'rate' => $total]],
        ]]]);

        return $id;
    }

    private function pay(int $amount, array $allocations = [], ?string $id = null)
    {
        $data = ['id' => $id ?? (string) Str::uuid7(), 'series' => 'R', 'number' => ++$this->number, 'party_id' => $this->party,
            'doc_date' => '2026-12-20', 'total' => $amount];
        if ($allocations) {
            $data['allocations'] = $allocations;
        }

        return $this->push([['table' => 'payment_in', 'data' => $data]]);
    }

    /** @return array<string, int> bill id => amount matched by posted payments */
    private function matched(): array
    {
        return DB::table('payment_allocations as a')->join('documents as p', 'p.id', '=', 'a.payment_id')
            ->where('p.status', 'posted')->groupBy('a.bill_id')
            ->selectRaw('a.bill_id, sum(a.amount) as total')->get()
            ->mapWithKeys(fn ($r) => [$r->bill_id => (int) $r->total])->all();
    }

    public function test_the_rule_matches_shared_fixtures(): void
    {
        $cases = json_decode(file_get_contents(base_path('../../packages/fixtures/allocation.json')), true);
        foreach ($cases as $c) {
            $this->assertSame($c['expected'], Allocation::plan($c['open'], $c['amount'], $c['requested']), $c['name']);
        }
    }

    public function test_without_a_choice_the_oldest_bills_are_settled_first(): void
    {
        $old = $this->bill(50000, '2026-12-01');
        $new = $this->bill(30000, '2026-12-05');
        $this->pay(60000)->assertJsonPath('results.0.status', 'applied');

        $this->assertEquals([$old => 50000, $new => 10000], $this->matched());
    }

    public function test_the_devices_choice_is_kept_with_its_own_row_id(): void
    {
        $old = $this->bill(50000, '2026-12-01');
        $new = $this->bill(30000, '2026-12-05');
        $rowId = (string) Str::uuid7();
        $this->pay(40000, [['id' => $rowId, 'bill_id' => $new, 'amount' => 30000]]);

        $this->assertEquals([$new => 30000, $old => 10000], $this->matched());
        $this->assertSame($new, DB::table('payment_allocations')->where('id', $rowId)->value('bill_id'));
    }

    public function test_a_bill_another_phone_already_paid_is_skipped_not_refused(): void
    {
        $old = $this->bill(50000, '2026-12-01');
        $new = $this->bill(30000, '2026-12-05');
        $this->pay(30000, [['id' => (string) Str::uuid7(), 'bill_id' => $new, 'amount' => 30000]]); // phone 1 pays it
        // phone 2 had not heard, and also chose the newer bill
        $this->pay(20000, [['id' => (string) Str::uuid7(), 'bill_id' => $new, 'amount' => 20000]])->assertJsonPath('results.0.status', 'applied');

        $this->assertEquals([$new => 30000, $old => 20000], $this->matched());
    }

    public function test_cancelling_a_payment_opens_its_bills_again(): void
    {
        $bill = $this->bill(50000, '2026-12-01');
        $payment = (string) Str::uuid7();
        $this->pay(50000, [], $payment);
        $this->push([['table' => 'reverse', 'data' => ['id' => (string) Str::uuid7(), 'series' => 'X', 'number' => 1, 'doc_date' => '2026-12-21', 'target_id' => $payment]]]);
        $this->assertSame([], $this->matched());

        $this->pay(20000);
        $this->assertEquals([$bill => 20000], $this->matched());
    }

    public function test_another_partys_bill_is_refused(): void
    {
        $other = (string) Str::uuid7();
        $this->push([['table' => 'parties', 'data' => ['id' => $other, 'name' => 'Karim']]]);
        $this->bill(50000, '2026-12-01');
        $theirs = $this->bill(10000, '2026-12-02', $other);

        $this->pay(10000, [['id' => (string) Str::uuid7(), 'bill_id' => $theirs, 'amount' => 10000]])
            ->assertJsonPath('results.0.code', 'invalid');
        $this->assertSame(0, DB::table('payment_allocations')->count());
    }

    public function test_devices_pull_the_matches(): void
    {
        $bill = $this->bill(50000, '2026-12-01');
        $this->pay(20000);

        $rows = $this->getJson('/api/v1/sync/pull?cursor=0', ['X-Business-Id' => $this->shop->id])->assertOk()->json('changes.payment_allocations');
        $this->assertCount(1, $rows);
        $this->assertEquals([$bill, 20000], [$rows[0]['bill_id'], (int) $rows[0]['amount']]);
    }
}
