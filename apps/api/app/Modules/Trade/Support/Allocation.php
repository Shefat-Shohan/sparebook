<?php

namespace App\Modules\Trade\Support;

/**
 * Which bills a payment settles: chosen bills first, each no more than it still owes, then the oldest open
 * bills. A chosen bill that is no longer open is skipped, never refused. Mirrors
 * packages/domain/src/allocation.ts; packages/fixtures/allocation.json keeps the two equal.
 */
final class Allocation
{
    /**
     * @param  list<array{id: string, open: int}>  $openBills  oldest first
     * @param  list<array{billId: string, amount: int}>  $requested
     * @return list<array{billId: string, amount: int}>
     */
    public static function plan(array $openBills, int $amount, array $requested = []): array
    {
        $open = array_column($openBills, 'open', 'id');
        $plan = [];
        $remaining = $amount;

        $take = function (string $billId, int $wanted) use (&$open, &$plan, &$remaining): void {
            $amt = min($wanted, $open[$billId] ?? 0, $remaining);
            if ($amt <= 0) {
                return;
            }
            $plan[$billId] = ($plan[$billId] ?? 0) + $amt;
            $open[$billId] -= $amt;
            $remaining -= $amt;
        };

        foreach ($requested as $r) {
            $take($r['billId'], $r['amount']);
        }
        foreach ($openBills as $bill) {
            $take($bill['id'], PHP_INT_MAX);
        }

        $out = [];
        foreach ($plan as $billId => $amt) {
            $out[] = ['billId' => (string) $billId, 'amount' => $amt];
        }

        return $out;
    }
}
