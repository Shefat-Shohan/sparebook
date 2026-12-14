import { lineAmount, type Poisha } from './money';

/** One sale line as the server sees it: quantity in thousandths, rate and discount in poisha. */
export interface SaleLineInput {
  qtyMilli: number;
  rate: Poisha;
  discount: Poisha;
}

export type SaleTotalsError = 'line_negative' | 'total_negative' | 'overpaid' | 'party_required';

export type SaleTotals =
  | { ok: true; subtotal: Poisha; total: Poisha; due: Poisha }
  | { ok: false; error: SaleTotalsError };

/**
 * The money rules of a sale, exactly as the server applies them before it accepts one
 * (apps/api/app/Modules/Trade/Support/SaleTotals.php). Shared cases in packages/fixtures/sale-totals.json
 * keep the two copies giving the same answers, so a memo the phone saved is never rejected for a total
 * worked out differently.
 */
export function saleTotals(lines: SaleLineInput[], discount: Poisha, paid: Poisha, hasParty: boolean): SaleTotals {
  let subtotal = 0;
  for (const line of lines) {
    const amount = lineAmount(line.qtyMilli, line.rate) - line.discount;
    if (amount < 0) return { ok: false, error: 'line_negative' };
    subtotal += amount;
  }
  const total = subtotal - discount;
  if (total < 0) return { ok: false, error: 'total_negative' };
  if (paid > total) return { ok: false, error: 'overpaid' };
  const due = total - paid;
  if (due > 0 && !hasParty) return { ok: false, error: 'party_required' };
  return { ok: true, subtotal, total, due };
}
