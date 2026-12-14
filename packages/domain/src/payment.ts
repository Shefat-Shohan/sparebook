import { parseTaka } from './item';
import type { Poisha } from './money';

export type CollectResult =
  | { ok: true; amount: Poisha }
  | { ok: false; error: 'amount_invalid' | 'exceeds_due' };

/** Money received from a customer against their due: a positive amount, no more than they owe. An empty box means all of it. */
export function settleCollection(due: Poisha, amountText: string): CollectResult {
  const text = amountText.trim();
  const amount = text === '' ? due : parseTaka(text);
  if (amount === null || amount <= 0) return { ok: false, error: 'amount_invalid' };
  if (amount > due) return { ok: false, error: 'exceeds_due' };
  return { ok: true, amount };
}

export type PaymentError = 'paid_invalid' | 'overpaid' | 'party_required';

export type PaymentResult =
  | { ok: true; paid: Poisha; due: Poisha }
  | { ok: false; error: PaymentError };

/**
 * What the customer pays now against a memo total. An empty box means paid in full, which is the
 * common cash sale. Paying less leaves a due, and a due needs a customer to carry it (the server enforces the same).
 */
export function settlePayment(total: Poisha, paidText: string, hasParty: boolean): PaymentResult {
  const text = paidText.trim();
  const paid = text === '' ? total : parseTaka(text);
  if (paid === null) return { ok: false, error: 'paid_invalid' };
  if (paid > total) return { ok: false, error: 'overpaid' };
  const due = total - paid;
  if (due > 0 && !hasParty) return { ok: false, error: 'party_required' };
  return { ok: true, paid, due };
}
