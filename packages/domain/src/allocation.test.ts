import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { planAllocation, type Allocation, type OpenBill } from './allocation';

interface Case { name: string; open: OpenBill[]; amount: number; requested: Allocation[]; expected: Allocation[] }

const cases = JSON.parse(readFileSync(new URL('../../fixtures/allocation.json', import.meta.url), 'utf8')) as Case[];

describe('matching a payment to bills (shared with the PHP tests)', () => {
  for (const c of cases) {
    it(c.name, () => {
      expect(planAllocation(c.open, c.amount, c.requested)).toEqual(c.expected);
    });
  }

  it('never matches more than the payment or more than any bill owes', () => {
    for (const c of cases) {
      const plan = planAllocation(c.open, c.amount, c.requested);
      expect(plan.reduce((s, a) => s + a.amount, 0)).toBeLessThanOrEqual(c.amount);
      for (const a of plan) expect(a.amount).toBeLessThanOrEqual(c.open.find((b) => b.id === a.billId)!.open);
    }
  });
});
