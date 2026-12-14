import { lineAmount } from '@sparebook/domain/src/money';
import type { SqlDb } from './types';

export interface DailyReport {
  date: string;
  sales: { count: number; total: number; discount: number; paid: number; due: number };
  /** Cost of the goods sold, at each line's cost when it was sold. */
  costOfGoods: number;
  /** Sales total less cost of goods. */
  profit: number;
  collected: { count: number; total: number };
  purchases: { count: number; total: number; paid: number; due: number };
  paidToSuppliers: { count: number; total: number };
  /** Value of stock found (positive) or missing (negative) in stock counts that day. Kept apart from profit. */
  stockAdjustment: number;
  /** Cash that came in and went out today. Not a till balance: it knows nothing of yesterday's cash. */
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
  const docs = await db.all<{ type: string; total: number; discount: number; paid: number }>(
    `SELECT type, total, discount, paid FROM documents WHERE doc_date = ? AND status = 'posted'`,
    [date],
  );

  const report: DailyReport = {
    date,
    sales: { count: 0, total: 0, discount: 0, paid: 0, due: 0 },
    costOfGoods: 0,
    profit: 0,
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
  report.cash.in = report.sales.paid + report.collected.total;
  report.cash.out = report.purchases.paid + report.paidToSuppliers.total;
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
