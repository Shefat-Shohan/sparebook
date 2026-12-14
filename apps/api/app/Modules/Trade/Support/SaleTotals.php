<?php

namespace App\Modules\Trade\Support;

/**
 * The money rules of a sale. Mirrors packages/domain/src/sale.ts; shared cases in
 * packages/fixtures/sale-totals.json keep the two copies giving the same answers.
 */
final class SaleTotals
{
    /** @param list<int> $lineAmounts each line's amount after its own discount, in the order given */
    private function __construct(
        public readonly int $subtotal,
        public readonly int $total,
        public readonly int $due,
        public readonly array $lineAmounts,
    ) {}

    /**
     * @param  list<array{qty_milli:int, rate:int, discount?:int|null}>  $lines
     *
     * @throws SaleTotalsRefused with one of line_negative, total_negative, overpaid, party_required
     */
    public static function compute(array $lines, int $discount, int $paid, bool $hasParty): self
    {
        $amounts = [];
        foreach ($lines as $line) {
            $amount = Money::lineAmount($line['qty_milli'], $line['rate']) - ($line['discount'] ?? 0);
            if ($amount < 0) {
                throw new SaleTotalsRefused('line_negative');
            }
            $amounts[] = $amount;
        }

        $subtotal = array_sum($amounts);
        $total = $subtotal - $discount;
        if ($total < 0) {
            throw new SaleTotalsRefused('total_negative');
        }
        if ($paid > $total) {
            throw new SaleTotalsRefused('overpaid');
        }
        $due = $total - $paid;
        if ($due > 0 && ! $hasParty) {
            throw new SaleTotalsRefused('party_required');
        }

        return new self($subtotal, $total, $due, $amounts);
    }
}
