import { lineAmount } from '@sparebook/domain/src/money';
import { isMoneyAccount, MONEY_ACCOUNTS, type MoneyAccount } from '@sparebook/domain/src/money-kinds';
import type { SqlDb, SqlValue } from './types';

export interface DailyReport {
  date: string;
  sales: { count: number; total: number; discount: number; paid: number; due: number };
  /** Cost of the goods sold, at each line's cost when it was sold. */
  costOfGoods: number;
  /** Sales total less cost of goods. */
  profit: number;
  /** Money spent running the shop that day, by category. */
  expenses: { count: number; total: number; byCategory: Record<string, number> };
  /** Profit less the day's expenses. */
  netProfit: number;
  collected: { count: number; total: number };
  purchases: { count: number; total: number; paid: number; due: number };
  paidToSuppliers: { count: number; total: number };
  /** Value of stock found (positive) or missing (negative) in stock counts that day. Kept apart from profit. */
  stockAdjustment: number;
  /** Money through the cash account today (not bank, bKash or Nagad). Not a till balance: see cashBook for that. */
  cash: { in: number; out: number; net: number };
  topItems: { itemId: string; name: string; qtyMilli: number; amount: number }[];
}

export interface Outstanding {
  /** What customers owe the shop right now. */
  receivable: number;
  /** What the shop owes suppliers right now. */
  payable: number;
}

const TOP_ITEMS = 5;

/** Everything one day's posted memos add up to, worked out from the phone's own data so it works offline. */
export async function dailyReport(db: SqlDb, date: string): Promise<DailyReport> {
  const docs = await db.all<{ type: string; total: number; discount: number; paid: number; category: string | null }>(
    `SELECT type, total, discount, paid, category FROM documents WHERE doc_date = ? AND status = 'posted'`,
    [date],
  );

  const report: DailyReport = {
    date,
    sales: { count: 0, total: 0, discount: 0, paid: 0, due: 0 },
    costOfGoods: 0,
    profit: 0,
    expenses: { count: 0, total: 0, byCategory: {} },
    netProfit: 0,
    collected: { count: 0, total: 0 },
    purchases: { count: 0, total: 0, paid: 0, due: 0 },
    paidToSuppliers: { count: 0, total: 0 },
    stockAdjustment: 0,
    cash: { in: 0, out: 0, net: 0 },
    topItems: [],
  };

  for (const d of docs) {
    if (d.type === 'sale') {
      report.sales.count++;
      report.sales.total += d.total;
      report.sales.discount += d.discount;
      report.sales.paid += d.paid;
      report.sales.due += d.total - d.paid;
    } else if (d.type === 'payment_in') {
      report.collected.count++;
      report.collected.total += d.total;
    } else if (d.type === 'purchase') {
      report.purchases.count++;
      report.purchases.total += d.total;
      report.purchases.paid += d.paid;
      report.purchases.due += d.total - d.paid;
    } else if (d.type === 'payment_out') {
      report.paidToSuppliers.count++;
      report.paidToSuppliers.total += d.total;
    } else if (d.type === 'expense') {
      report.expenses.count++;
      report.expenses.total += d.total;
      const category = d.category ?? 'other';
      report.expenses.byCategory[category] = (report.expenses.byCategory[category] ?? 0) + d.total;
    }
  }

  const lines = await db.all<{ item_id: string; name: string | null; qty_milli: number; amount: number; unit_cost: number }>(
    `SELECT l.item_id, i.name, l.qty_milli, l.amount, l.unit_cost
     FROM document_lines l
     JOIN documents d ON d.id = l.document_id
     LEFT JOIN items i ON i.id = l.item_id
     WHERE d.doc_date = ? AND d.type = 'sale' AND d.status = 'posted'`,
    [date],
  );

  const byItem = new Map<string, { itemId: string; name: string; qtyMilli: number; amount: number }>();
  for (const l of lines) {
    report.costOfGoods += lineAmount(l.qty_milli, l.unit_cost);
    const row = byItem.get(l.item_id) ?? { itemId: l.item_id, name: l.name ?? '', qtyMilli: 0, amount: 0 };
    row.qtyMilli += l.qty_milli;
    row.amount += l.amount;
    byItem.set(l.item_id, row);
  }
  report.topItems = [...byItem.values()].sort((a, b) => b.amount - a.amount).slice(0, TOP_ITEMS);

  const adjusted = await db.all<{ value: number | null }>(
    `SELECT SUM(l.amount) AS value
     FROM document_lines l JOIN documents d ON d.id = l.document_id
     WHERE d.doc_date = ? AND d.type = 'stock_adjustment' AND d.status = 'posted'`,
    [date],
  );
  report.stockAdjustment = adjusted[0]?.value ?? 0;

  report.profit = report.sales.total - report.costOfGoods;
  report.netProfit = report.profit - report.expenses.total;
  const book = await cashBook(db, date);
  report.cash.in = book.accounts.cash.in;
  report.cash.out = book.accounts.cash.out;
  report.cash.net = report.cash.in - report.cash.out;
  return report;
}

/** Totals of every customer's due and every supplier's payable, as of now. */
export async function outstanding(db: SqlDb): Promise<Outstanding> {
  const row = (
    await db.all<{ receivable: number | null; payable: number | null }>(
      `SELECT SUM(CASE WHEN balance > 0 THEN balance ELSE 0 END) AS receivable,
              SUM(CASE WHEN balance < 0 THEN -balance ELSE 0 END) AS payable
       FROM parties WHERE deleted = 0`,
    )
  )[0];
  return { receivable: row?.receivable ?? 0, payable: row?.payable ?? 0 };
}

/** One memo on a party's statement. Amounts are poisha; positive balance means the party owes the shop. */
export interface StatementRow {
  documentId: string;
  type: string;
  series: string;
  number: number;
  docDate: string;
  /** What this memo added to what the party owes: a sale's total, money paid out to them, what was paid on a purchase. */
  debit: number;
  /** What this memo took off: money paid on a sale, money received from them, a purchase's total. */
  credit: number;
  /** The party's balance after this memo. */
  balance: number;
  /** A cancelled memo is listed so nothing silently disappears, but it no longer changes the balance. */
  cancelled: boolean;
}

export interface PartyStatement {
  partyId: string;
  /** Inclusive dates in YYYY-MM-DD; null means from the first memo, or up to the last. */
  from: string | null;
  to: string | null;
  /** The balance before the first day shown. */
  opening: number;
  rows: StatementRow[];
  totals: { debit: number; credit: number };
  /** The balance after the last day shown. With no end date this equals the party's balance on this phone. */
  closing: number;
}

/** How one posted memo changes a party's balance, split into what it adds and what it takes off. */
function debitCredit(type: string, total: number, paid: number): { debit: number; credit: number } {
  switch (type) {
    case 'sale': return { debit: total, credit: paid };
    case 'purchase': return { debit: paid, credit: total };
    case 'payment_in': return { debit: 0, credit: total };
    case 'payment_out': return { debit: total, credit: 0 };
    default: return { debit: 0, credit: 0 };
  }
}

/**
 * A party's statement: every memo with them, in date order, with a running balance. Worked out on the
 * device from its own memos, so it works offline. Cancelling memos are left out; the memo they cancelled is
 * shown as cancelled with no effect, which nets to the same balance. Memo ids are time-ordered
 * (UUIDv7), so memos on the same day appear in the order they were made.
 */
export async function partyStatement(
  db: SqlDb,
  partyId: string,
  range: { from?: string | null; to?: string | null } = {},
): Promise<PartyStatement> {
  const from = range.from ?? null;
  const to = range.to ?? null;
  const docs = await db.all<{
    id: string; type: string; series: string; number: number; doc_date: string; total: number; paid: number; status: string;
  }>(
    `SELECT id, type, series, number, doc_date, total, paid, status FROM documents
     WHERE party_id = ? AND type != 'reversal' AND status IN ('posted', 'reversed') AND (? IS NULL OR doc_date <= ?)
     ORDER BY doc_date, id`,
    [partyId, to, to],
  );

  let balance = 0;
  let opening = 0;
  const rows: StatementRow[] = [];
  const totals = { debit: 0, credit: 0 };
  for (const d of docs) {
    const cancelled = d.status !== 'posted';
    const { debit, credit } = cancelled ? { debit: 0, credit: 0 } : debitCredit(d.type, d.total, d.paid);
    balance += debit - credit;
    if (from !== null && d.doc_date < from) {
      opening = balance;
      continue;
    }
    totals.debit += debit;
    totals.credit += credit;
    rows.push({
      documentId: d.id, type: d.type, series: d.series, number: d.number, docDate: d.doc_date,
      debit, credit, balance, cancelled,
    });
  }
  return { partyId, from, to, opening, rows, totals, closing: balance };
}

/** One movement of money through one account. Positive is money in, negative is money out. */
export interface MoneyMovement {
  documentId: string;
  type: string;
  series: string;
  number: number;
  docDate: string;
  account: MoneyAccount;
  amount: number;
  party: string | null;
  category: string | null;
  note: string | null;
}

interface MoneyDoc {
  id: string; type: string; series: string; number: number; doc_date: string; total: number; paid: number;
  account: string | null; to_account: string | null; category: string | null; note: string | null; party: string | null;
}

/** How a posted memo moves money. Memos made before money accounts existed have no account: that means cash. */
function movementsOf(d: MoneyDoc): MoneyMovement[] {
  const base = {
    documentId: d.id, type: d.type, series: d.series, number: d.number, docDate: d.doc_date,
    party: d.party, category: d.category, note: d.note,
  };
  const account: MoneyAccount = isMoneyAccount(d.account) ? d.account : 'cash';
  const move = (amount: number, on: MoneyAccount = account): MoneyMovement[] => (amount === 0 ? [] : [{ ...base, account: on, amount }]);
  switch (d.type) {
    case 'sale': return move(d.paid);
    case 'purchase': return move(-d.paid);
    case 'payment_in': return move(d.total);
    case 'payment_out': return move(-d.total);
    case 'expense': return move(-d.total);
    case 'money_adjust': return move(d.total);
    case 'transfer':
      return isMoneyAccount(d.to_account) ? [...move(-d.total), ...move(d.total, d.to_account)] : [];
    default: return [];
  }
}

async function moneyDocs(db: SqlDb, where: string, params: SqlValue[]): Promise<MoneyDoc[]> {
  return db.all<MoneyDoc>(
    `SELECT d.id, d.type, d.series, d.number, d.doc_date, d.total, d.paid, d.account, d.to_account, d.category, d.note,
            p.name AS party
     FROM documents d LEFT JOIN parties p ON p.id = d.party_id
     WHERE d.status = 'posted' AND ${where}
     ORDER BY d.doc_date, d.id`,
    params,
  );
}

const zeroBalances = (): Record<MoneyAccount, number> => ({ cash: 0, bank: 0, bkash: 0, nagad: 0 });

/** What each money account holds right now, from every posted memo on this device. */
export async function moneyBalances(db: SqlDb): Promise<Record<MoneyAccount, number>> {
  const balances = zeroBalances();
  for (const d of await moneyDocs(db, '1 = 1', [])) for (const m of movementsOf(d)) balances[m.account] += m.amount;
  return balances;
}

export interface CashBook {
  date: string;
  /** For each account: what it held when the day began, what came in and went out, and what it holds at day end. */
  accounts: Record<MoneyAccount, { opening: number; in: number; out: number; closing: number }>;
  /** The day's movements, in the order the memos were made. */
  movements: MoneyMovement[];
}

/** One day's money: opening and closing balance of each account, and every movement that day. */
export async function cashBook(db: SqlDb, date: string): Promise<CashBook> {
  const opening = zeroBalances();
  for (const d of await moneyDocs(db, 'd.doc_date < ?', [date])) for (const m of movementsOf(d)) opening[m.account] += m.amount;

  const movements = (await moneyDocs(db, 'd.doc_date = ?', [date])).flatMap(movementsOf);
  const accounts = Object.fromEntries(
    MONEY_ACCOUNTS.map((a) => {
      const mine = movements.filter((m) => m.account === a);
      const inSum = mine.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0);
      const outSum = mine.filter((m) => m.amount < 0).reduce((s, m) => s - m.amount, 0);
      return [a, { opening: opening[a], in: inSum, out: outSum, closing: opening[a] + inSum - outSum }];
    }),
  ) as CashBook['accounts'];
  return { date, accounts, movements };
}
