import type { Poisha } from './money';

/** A bill with money still owed on it, oldest first. */
export interface OpenBill {
  id: string;
  open: Poisha;
}

export interface Allocation {
  billId: string;
  amount: Poisha;
}

/**
 * Which bills a payment settles. Bills the shopkeeper chose are paid first, each no more than it still owes;
 * whatever is left goes to the oldest open bills. A chosen bill that is no longer open (paid on another
 * phone, or cancelled) is skipped rather than refused, so a payment is never lost over a stale choice. Any
 * amount beyond every open bill stays unmatched.
 *
 * Mirrors apps/api/app/Modules/Trade/Support/Allocation.php; packages/fixtures/allocation.json keeps them equal.
 */
export function planAllocation(openBills: OpenBill[], amount: Poisha, requested: Allocation[] = []): Allocation[] {
  const open = new Map(openBills.map((b) => [b.id, b.open]));
  const plan: Allocation[] = [];
  let remaining = amount;
  const take = (billId: string, wanted: Poisha) => {
    const amt = Math.min(wanted, open.get(billId) ?? 0, remaining);
    if (amt <= 0) return;
    const existing = plan.find((a) => a.billId === billId);
    if (existing) existing.amount += amt;
    else plan.push({ billId, amount: amt });
    open.set(billId, open.get(billId)! - amt);
    remaining -= amt;
  };
  for (const r of requested) take(r.billId, r.amount);
  for (const b of openBills) take(b.id, Infinity);
  return plan;
}
