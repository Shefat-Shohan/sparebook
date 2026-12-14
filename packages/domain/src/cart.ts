import { toAsciiDigits, toBanglaDigits } from './digits';
import { lineAmount, type Poisha } from './money';

export interface CartLine {
  itemId: string;
  name: string;
  /** Quantity in thousandths (1000 = 1 piece). */
  qtyMilli: number;
  rate: Poisha;
  discount: Poisha;
}

export interface Cart {
  lines: CartLine[];
  discount: Poisha;
}

export interface SellableItem {
  id: string;
  name: string;
  rate: Poisha;
}

export const emptyCart: Cart = { lines: [], discount: 0 };

/** Tapping the same item again adds one more piece to its line instead of a second line. */
export function addItem(cart: Cart, item: SellableItem, qtyMilli = 1000): Cart {
  const found = cart.lines.some((l) => l.itemId === item.id);
  const lines = found
    ? cart.lines.map((l) => (l.itemId === item.id ? { ...l, qtyMilli: l.qtyMilli + qtyMilli } : l))
    : [...cart.lines, { itemId: item.id, name: item.name, qtyMilli, rate: item.rate, discount: 0 }];
  return { ...cart, lines };
}

/** A quantity of zero or less removes the line. */
export function setQty(cart: Cart, itemId: string, qtyMilli: number): Cart {
  if (qtyMilli <= 0) return removeItem(cart, itemId);
  return { ...cart, lines: cart.lines.map((l) => (l.itemId === itemId ? { ...l, qtyMilli } : l)) };
}

export function removeItem(cart: Cart, itemId: string): Cart {
  return { ...cart, lines: cart.lines.filter((l) => l.itemId !== itemId) };
}

export function lineTotal(line: CartLine): Poisha {
  return lineAmount(line.qtyMilli, line.rate) - line.discount;
}

export function cartTotals(cart: Cart): { subtotal: Poisha; total: Poisha } {
  const subtotal = cart.lines.reduce((sum, l) => sum + lineTotal(l), 0);
  return { subtotal, total: subtotal - cart.discount };
}

/** 2500 -> "2.5", 3000 -> "3". With bnDigits the digits are Bangla. */
export function formatQty(qtyMilli: number, bnDigits = false): string {
  const whole = Math.trunc(qtyMilli / 1000);
  const frac = String(qtyMilli % 1000).padStart(3, '0').replace(/0+$/, '');
  const text = frac ? `${whole}.${frac}` : String(whole);
  return bnDigits ? toBanglaDigits(text) : text;
}

/**
 * Reads a quantity a shopkeeper typed into thousandths: "2.5" gives 2500, "১২" gives 12000.
 * Up to three decimals, positive, under a million pieces. Anything else gives null.
 */
export function parseQty(text: string): number | null {
  const clean = toAsciiDigits(text).replace(/[\s,]/g, '');
  const m = /^(\d{1,6})(?:\.(\d{1,3}))?$/.exec(clean);
  if (!m) return null;
  const milli = Number(m[1]) * 1000 + Number((m[2] ?? '').padEnd(3, '0') || 0);
  return milli > 0 ? milli : null;
}

/**
 * Reads a counted stock quantity into thousandths. Unlike a sale quantity, zero is a real answer
 * ("none left"). Returns null for anything that is not a count.
 */
export function parseCount(text: string): number | null {
  const clean = toAsciiDigits(text).replace(/[\s,]/g, '');
  if (!/^\d{1,6}(?:\.\d{1,3})?$/.test(clean)) return null;
  const [whole = '0', frac = ''] = clean.split('.');
  return Number(whole) * 1000 + Number(frac.padEnd(3, '0') || 0);
}

/**
 * The difference a stock count found: counted minus what the phone showed. Empty text means "not counted"
 * and gives 0 (no change). Returns null for text that is not a count.
 */
export function countDifference(currentMilli: number, countedText: string): number | null {
  if (countedText.trim() === '') return 0;
  const counted = parseCount(countedText);
  return counted === null ? null : counted - currentMilli;
}

export interface PurchaseLine {
  itemId: string;
  qtyMilli: number;
  /** Buying price for one piece. */
  cost: Poisha;
}

export interface PurchaseMeta {
  id: string;
  series: string;
  number: number;
  docDate: string;
  partyId?: string | null;
  paid: Poisha;
  newId: () => string;
}

export function purchaseTotal(lines: PurchaseLine[]): Poisha {
  return lines.reduce((sum, l) => sum + lineAmount(l.qtyMilli, l.cost), 0);
}

/** The change the sync API expects for stock bought from a supplier. */
export function buildPurchasePush(lines: PurchaseLine[], meta: PurchaseMeta) {
  if (lines.length === 0) throw new Error('Cannot save an empty purchase');
  return {
    table: 'purchase' as const,
    data: {
      id: meta.id,
      series: meta.series,
      number: meta.number,
      party_id: meta.partyId ?? null,
      doc_date: meta.docDate,
      paid: meta.paid,
      total: purchaseTotal(lines),
      lines: lines.map((l) => ({ id: meta.newId(), item_id: l.itemId, qty_milli: l.qtyMilli, rate: l.cost })),
    },
  };
}

export interface SaleMeta {
  /** UUIDv7 made on the device. */
  id: string;
  series: string;
  number: number;
  /** YYYY-MM-DD in Bangladesh time. */
  docDate: string;
  partyId?: string | null;
  /** Defaults to the full total (cash sale). */
  paid?: Poisha;
  /** Makes an id for each line. */
  newId: () => string;
}

/** The change the sync API expects for a sale. The server recalculates and rejects a mismatch. */
export function buildSalePush(cart: Cart, meta: SaleMeta) {
  if (cart.lines.length === 0) throw new Error('Cannot save an empty sale');
  const { total } = cartTotals(cart);
  return {
    table: 'sale' as const,
    data: {
      id: meta.id,
      series: meta.series,
      number: meta.number,
      party_id: meta.partyId ?? null,
      doc_date: meta.docDate,
      discount: cart.discount,
      paid: meta.paid ?? total,
      total,
      lines: cart.lines.map((l) => ({
        id: meta.newId(),
        item_id: l.itemId,
        qty_milli: l.qtyMilli,
        rate: l.rate,
        discount: l.discount,
      })),
    },
  };
}
