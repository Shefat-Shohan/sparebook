import { describe, expect, it } from 'vitest';
import { parseTaka, validateItem } from './item';

describe('parseTaka', () => {
  it('reads taka into whole poisha', () => {
    expect(parseTaka('350')).toBe(35000);
    expect(parseTaka('350.5')).toBe(35050);
    expect(parseTaka('350.05')).toBe(35005);
    expect(parseTaka('0.5')).toBe(50);
  });

  it('accepts Bangla digits, commas, spaces and the taka sign', () => {
    expect(parseTaka('১,২৫০.৫০')).toBe(125050);
    expect(parseTaka(' ৳ 85 ')).toBe(8500);
  });

  it('rejects anything that is not an amount', () => {
    for (const bad of ['', 'abc', '-5', '1.234', '1..2', '.5', '5.', '1e3', '1234567890']) {
      expect(parseTaka(bad), bad).toBeNull();
    }
  });
});

describe('validateItem', () => {
  it('needs only a name and a selling price', () => {
    expect(validateItem({ name: ' ক্লাচ   প্লেট ', code: '', price: '৩৫০', cost: '' })).toEqual({
      ok: true,
      value: { name: 'ক্লাচ প্লেট', code: null, price: 35000, cost: 0 },
    });
  });

  it('keeps the code and cost when given', () => {
    expect(validateItem({ name: 'Plug', code: ' NGK-CR7 ', price: '280', cost: '190.50' })).toEqual({
      ok: true,
      value: { name: 'Plug', code: 'NGK-CR7', price: 28000, cost: 19050 },
    });
  });

  it('reports every problem at once', () => {
    expect(validateItem({ name: '  ', code: '', price: '0', cost: 'x' })).toEqual({
      ok: false,
      errors: { name: 'name_required', price: 'price_invalid', cost: 'cost_invalid' },
    });
  });

  it('rejects names over 255 characters', () => {
    expect(validateItem({ name: 'a'.repeat(256), code: '', price: '10', cost: '' })).toEqual({
      ok: false,
      errors: { name: 'name_too_long' },
    });
  });
});
