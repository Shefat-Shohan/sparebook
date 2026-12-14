import { describe, expect, it } from 'vitest';
import { settleCollection, settlePayment } from './payment';

describe('settleCollection', () => {
  it('takes the whole due when empty, or a part of it', () => {
    expect(settleCollection(57500, '')).toEqual({ ok: true, amount: 57500 });
    expect(settleCollection(57500, '২০০')).toEqual({ ok: true, amount: 20000 });
    expect(settleCollection(57500, '575')).toEqual({ ok: true, amount: 57500 });
  });

  it('refuses zero, garbage, and more than is owed', () => {
    expect(settleCollection(57500, '0')).toEqual({ ok: false, error: 'amount_invalid' });
    expect(settleCollection(57500, 'x')).toEqual({ ok: false, error: 'amount_invalid' });
    expect(settleCollection(57500, '576')).toEqual({ ok: false, error: 'exceeds_due' });
  });
});

describe('settlePayment', () => {
  it('treats an empty box as paid in full', () => {
    expect(settlePayment(115500, '', false)).toEqual({ ok: true, paid: 115500, due: 0 });
    expect(settlePayment(115500, '  ', false)).toEqual({ ok: true, paid: 115500, due: 0 });
  });

  it('leaves a due when part is paid, if there is a customer', () => {
    expect(settlePayment(115500, '৫০০', true)).toEqual({ ok: true, paid: 50000, due: 65500 });
    expect(settlePayment(115500, '0', true)).toEqual({ ok: true, paid: 0, due: 115500 });
  });

  it('refuses a due with no customer', () => {
    expect(settlePayment(115500, '500', false)).toEqual({ ok: false, error: 'party_required' });
  });

  it('refuses more than the total, and garbage', () => {
    expect(settlePayment(1000, '11', true)).toEqual({ ok: false, error: 'overpaid' });
    expect(settlePayment(1000, 'abc', true)).toEqual({ ok: false, error: 'paid_invalid' });
  });

  it('accepts exactly the total', () => {
    expect(settlePayment(1000, '10', false)).toEqual({ ok: true, paid: 1000, due: 0 });
  });
});
