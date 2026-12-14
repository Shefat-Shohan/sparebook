import { formatDate, formatQty, formatTaka, lineTotal, toBanglaDigits, type CartLine } from '@sparebook/domain';

export interface ReceiptInput {
  shopName: string;
  series: string;
  number: number;
  /** YYYY-MM-DD in Bangladesh time. */
  docDate: string;
  /** HH:mm in Bangladesh time. */
  time?: string;
  lines: CartLine[];
  discount: number;
  paid: number;
  partyName?: string | null;
  /** What the party already owed before this memo (their balance just before it). Shown only when positive. */
  previousDue?: number;
}

/** Everything the receipt shows, already formatted, so the drawing code holds no business rules. */
export interface ReceiptData {
  shopName: string;
  memo: string;
  dateTime: string;
  party: string | null;
  lines: { name: string; qty: string; rate: string; amount: string }[];
  subtotal: string;
  discount: string | null;
  total: string;
  paid: string;
  due: string | null;
  /** For a party sale with an earlier due: what they owed before, and everything they owe now. */
  previousDue: string | null;
  totalDue: string | null;
  /** Set for a money-in or money-out slip, which has no item lines. */
  payment: { kind: 'in' | 'out'; amount: string; balance: string | null } | null;
}

export interface PaymentReceiptInput {
  shopName: string;
  kind: 'in' | 'out';
  series: string;
  number: number;
  docDate: string;
  time?: string;
  partyName: string;
  amount: number;
  /** The party's balance after this payment: positive = they owe the shop, negative = the shop owes them. */
  balanceAfter: number;
}

/**
 * A slip for money taken from a customer or paid to a supplier. The remaining amount is shown only while
 * something is still owed in the same direction as before (a customer still owing, or the shop still owing).
 */
export function buildPaymentReceipt(input: PaymentReceiptInput, opts: { bnDigits?: boolean } = {}): ReceiptData {
  const bn = opts.bnDigits ?? true;
  const money = (v: number) => formatTaka(v, { bnDigits: bn });
  const number = bn ? toBanglaDigits(String(input.number)) : String(input.number);
  const time = input.time ? (bn ? toBanglaDigits(input.time) : input.time) : null;
  const remaining = input.kind === 'in' ? Math.max(0, input.balanceAfter) : Math.max(0, -input.balanceAfter);

  return {
    shopName: input.shopName,
    memo: `${input.series}-${number}`,
    dateTime: [formatDate(input.docDate, bn), time].filter(Boolean).join(' '),
    party: input.partyName,
    lines: [],
    subtotal: money(input.amount),
    discount: null,
    total: money(input.amount),
    paid: money(input.amount),
    due: null,
    previousDue: null,
    totalDue: null,
    payment: { kind: input.kind, amount: money(input.amount), balance: remaining > 0 ? money(remaining) : null },
  };
}

/** The parts of a stored memo a reprint needs. Structural, so the phone and the web can pass their own rows. */
export interface MemoForReceipt {
  type: string;
  status: string;
  series: string;
  number: number;
  docDate: string;
  party: string | null;
  discount: number;
  total: number;
  paid: number;
  /** The party's balance today (positive: they owe the shop). */
  partyBalance: number | null;
}

export interface MemoLineForReceipt {
  itemId: string;
  name: string;
  qtyMilli: number;
  rate: number;
  discount: number;
}

/**
 * The slip for a stored memo that can be reprinted, or null. A sale shows what was paid and left due when it
 * was made. A payment shows the party's balance today. Cancelled memos, purchases and counts have no slip,
 * and a sale needs its lines loaded first.
 */
export function buildMemoReceipt(shopName: string, memo: MemoForReceipt, lines: MemoLineForReceipt[]): ReceiptData | null {
  if (memo.status !== 'posted') return null;
  if (memo.type === 'sale') {
    if (lines.length === 0) return null;
    return buildReceipt({
      shopName, series: memo.series, number: memo.number, docDate: memo.docDate, discount: memo.discount, paid: memo.paid, partyName: memo.party,
      lines: lines.map((l) => ({ itemId: l.itemId, name: l.name, qtyMilli: l.qtyMilli, rate: l.rate, discount: l.discount })),
    });
  }
  if (memo.type === 'payment_in' || memo.type === 'payment_out') {
    return buildPaymentReceipt({
      shopName, kind: memo.type === 'payment_in' ? 'in' : 'out', series: memo.series, number: memo.number, docDate: memo.docDate,
      partyName: memo.party ?? '', amount: memo.total, balanceAfter: memo.partyBalance ?? 0,
    });
  }
  return null;
}

export function buildReceipt(input: ReceiptInput, opts: { bnDigits?: boolean } = {}): ReceiptData {
  const bn = opts.bnDigits ?? true;
  const money = (v: number) => formatTaka(v, { bnDigits: bn });

  const subtotal = input.lines.reduce((sum, l) => sum + lineTotal(l), 0);
  const total = subtotal - input.discount;
  const due = total - input.paid;
  const previous = input.partyName ? (input.previousDue ?? 0) : 0;
  const number = bn ? toBanglaDigits(String(input.number)) : String(input.number);
  const time = input.time ? (bn ? toBanglaDigits(input.time) : input.time) : null;

  return {
    shopName: input.shopName,
    memo: `${input.series}-${number}`,
    dateTime: [formatDate(input.docDate, bn), time].filter(Boolean).join(' '),
    party: input.partyName ?? null,
    lines: input.lines.map((l) => ({
      name: l.name,
      qty: formatQty(l.qtyMilli, bn),
      rate: money(l.rate),
      amount: money(lineTotal(l)),
    })),
    subtotal: money(subtotal),
    discount: input.discount > 0 ? money(input.discount) : null,
    total: money(total),
    paid: money(input.paid),
    due: due > 0 ? money(due) : null,
    previousDue: previous > 0 ? money(previous) : null,
    totalDue: previous > 0 ? money(previous + Math.max(0, due)) : null,
    payment: null,
  };
}
