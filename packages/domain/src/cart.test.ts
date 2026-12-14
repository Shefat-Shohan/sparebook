import { describe, expect, it } from 'vitest';
import {
  addItem, buildPurchasePush, buildSalePush, cartTotals, countDifference, emptyCart, formatQty, parseCount, parseQty,
  purchaseTotal, removeItem, setQty,
} from './cart';
import { toAsciiDigits, toBanglaDigits } from './digits';
import { uuidv7 } from './uuid';

describe('stock count', () => {
  it('accepts zero and decimals, in either digit set', () => {
    expect(parseCount('0')).toBe(0);
    expect(parseCount('১২')).toBe(12000);
    expect(parseCount('2.5')).toBe(2500);
    for (const bad of ['', '-1', 'x', '1.2345']) expect(parseCount(bad), bad).toBeNull();
  });

  it('works out the difference from what the phone shows', () => {
    expect(countDifference(10000, '8')).toBe(-2000);
    expect(countDifference(10000, '12.5')).toBe(2500);
    expect(countDifference(10000, '10')).toBe(0);
    expect(countDifference(-3000, '0')).toBe(3000); // stock had gone negative from unrecorded buying
    expect(countDifference(10000, '')).toBe(0); // not counted
    expect(countDifference(10000, 'abc')).toBeNull();
  });
});

describe('purchases', () => {
  it('reads quantities in Bangla or English digits, up to three decimals', () => {
    expect(parseQty('12')).toBe(12000);
    expect(parseQty('২.৫')).toBe(2500);
    expect(parseQty('0.125')).toBe(125);
    for (const bad of ['', '0', '-1', '1.2345', 'x', '1e3', '1234567']) expect(parseQty(bad), bad).toBeNull();
  });

  it('totals lines by the shared rounding rule and builds the change', () => {
    const lines = [
      { itemId: 'a', qtyMilli: 10000, cost: 21000 },
      { itemId: 'b', qtyMilli: 2500, cost: 35000 },
    ];
    expect(purchaseTotal(lines)).toBe(210000 + 87500);
    let n = 0;
    const change = buildPurchasePush(lines, { id: 'p1', series: 'P', number: 4, docDate: '2026-12-14', partyId: 's1', paid: 100000, newId: () => `l${++n}` });
    expect(change).toEqual({
      table: 'purchase',
      data: {
        id: 'p1', series: 'P', number: 4, party_id: 's1', doc_date: '2026-12-14', paid: 100000, total: 297500,
        lines: [
          { id: 'l1', item_id: 'a', qty_milli: 10000, rate: 21000 },
          { id: 'l2', item_id: 'b', qty_milli: 2500, rate: 35000 },
        ],
      },
    });
  });

  it('refuses an empty purchase', () => {
    expect(() => buildPurchasePush([], { id: 'p', series: 'P', number: 1, docDate: '2026-12-14', paid: 0, newId: () => 'x' })).toThrow();
  });
});

const clutch ={ id: 'i1', name: 'ক্লাচ প্লেট', rate: 35000 };
const oil = { id: 'i2', name: 'ইঞ্জিন অয়েল', rate: 48000 };

describe('cart', () => {
  it('merges repeated taps into one line', () => {
    const cart = addItem(addItem(emptyCart, clutch), clutch);
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]!.qtyMilli).toBe(2000);
  });

  it('totals use integer poisha and the shared rounding', () => {
    let cart = addItem(emptyCart, clutch, 2500);
    cart = addItem(cart, oil);
    expect(cartTotals(cart)).toEqual({ subtotal: 87500 + 48000, total: 87500 + 48000 });
    expect(cartTotals({ ...cart, discount: 5000 }).total).toBe(130500);
  });

  it('a zero quantity removes the line', () => {
    const cart = addItem(emptyCart, clutch);
    expect(setQty(cart, 'i1', 0).lines).toHaveLength(0);
    expect(removeItem(cart, 'i1').lines).toHaveLength(0);
  });

  it('formats quantities', () => {
    expect(formatQty(2500)).toBe('2.5');
    expect(formatQty(3000)).toBe('3');
    expect(formatQty(250)).toBe('0.25');
    expect(formatQty(12000, true)).toBe('১২');
  });

  it('builds the push payload the API expects', () => {
    let n = 0;
    const push = buildSalePush(addItem(emptyCart, clutch, 2500), {
      id: 'doc-1', series: 'A', number: 7, docDate: '2026-12-13', newId: () => `line-${++n}`,
    });
    expect(push.table).toBe('sale');
    expect(push.data).toMatchObject({ id: 'doc-1', total: 87500, paid: 87500, party_id: null, discount: 0 });
    expect(push.data.lines[0]).toEqual({ id: 'line-1', item_id: 'i1', qty_milli: 2500, rate: 35000, discount: 0 });
  });

  it('refuses to save an empty sale', () => {
    expect(() => buildSalePush(emptyCart, { id: 'x', series: 'A', number: 1, docDate: '2026-12-13', newId: () => 'l' })).toThrow();
  });
});

describe('digits and ids', () => {
  it('converts digits both ways', () => {
    expect(toBanglaDigits('৳12,50')).toBe('৳১২,৫০');
    expect(toAsciiDigits('০১৭১২')).toBe('01712');
  });

  it('makes valid, time-ordered UUIDv7 ids', () => {
    const rnd = (b: Uint8Array) => b.fill(0xab);
    const a = uuidv7(rnd, 1_700_000_000_000);
    const b = uuidv7(rnd, 1_700_000_000_001);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
  });
});
