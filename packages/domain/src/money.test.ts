import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { formatTaka, lineAmount, sum, takaToPoisha } from './money';

describe('money', () => {
  it('groups lakh and crore', () => {
    expect(formatTaka(takaToPoisha(100000))).toBe('৳1,00,000');
    expect(formatTaka(takaToPoisha(12500000))).toBe('৳1,25,00,000');
  });
  it('formats Bangla digits and negatives', () => {
    expect(formatTaka(-125000, { bnDigits: true })).toBe('−৳১,২৫০');
  });
  it('line amount with fractional qty', () => {
    expect(lineAmount(2500, 35000)).toBe(87500);
  });
  it('matches the shared fixtures (also run by the PHP tests)', () => {
    const cases = JSON.parse(
      readFileSync(new URL('../../fixtures/line-amount.json', import.meta.url), 'utf8'),
    ) as { qtyMilli: number; rate: number; expected: number }[];
    for (const c of cases) expect(lineAmount(c.qtyMilli, c.rate)).toBe(c.expected);
  });
  it('rejects floats', () => {
    expect(() => sum([1.5])).toThrow();
  });
});
