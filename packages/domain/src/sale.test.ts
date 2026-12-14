import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cartTotals } from './cart';
import { saleTotals, type SaleLineInput } from './sale';

interface Case {
  name: string;
  lines: SaleLineInput[];
  discount: number;
  paid: number;
  hasParty: boolean;
  expected?: { subtotal: number; total: number; due: number };
  error?: string;
}

const cases = JSON.parse(readFileSync(new URL('../../fixtures/sale-totals.json', import.meta.url), 'utf8')) as Case[];

describe('sale totals (shared with the PHP tests)', () => {
  for (const c of cases) {
    it(c.name, () => {
      const result = saleTotals(c.lines, c.discount, c.paid, c.hasParty);
      if (c.error) expect(result).toEqual({ ok: false, error: c.error });
      else expect(result).toEqual({ ok: true, ...c.expected });
    });
  }

  it('the counter cart works out the same total the server will check', () => {
    for (const c of cases.filter((x) => x.expected)) {
      const cart = { discount: c.discount, lines: c.lines.map((l, i) => ({ itemId: String(i), name: '', ...l })) };
      expect(cartTotals(cart)).toEqual({ subtotal: c.expected!.subtotal, total: c.expected!.total });
    }
  });
});
