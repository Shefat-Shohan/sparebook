import { lineAmount } from '@sparebook/domain/src/money';
import { planAllocation, type Allocation } from '@sparebook/domain/src/allocation';
import { EXPENSE_CATEGORIES, isMoneyAccount, type ExpenseCategory, type MoneyAccount } from '@sparebook/domain/src/money-kinds';
import {
  cashBook, dailyReport, moneyBalances, outstanding, partyStatement,
  type CashBook, type DailyReport, type Outstanding, type PartyStatement,
} from './report';
import { ADDED_COLUMNS, PULL_TABLES, SCHEMA_SQL } from './schema';
import type { Change, OutboxEntry, PushResult, SqlDb, SqlValue, SyncStatus } from './types';

export interface SaleChange {
  table: 'sale';
  data: {
    id: string; series: string; number: number; party_id: string | null; doc_date: string;
    discount: number; paid: number; total: number;
    lines: { id: string; item_id: string; qty_milli: number; rate: number; discount: number }[];
  };
}

export interface PurchaseChange {
  table: 'purchase';
  data: {
    id: string; series: string; number: number; party_id: string | null; doc_date: string;
    paid: number; total: number;
    lines: { id: string; item_id: string; qty_milli: number; rate: number }[];
  };
}

export interface OpenBillRow {
  id: string;
  series: string;
  number: number;
  docDate: string;
  total: number;
  /** What is still owed on this bill. */
  open: number;
}

export interface PaymentInput {
  id: string;
  partyId: string;
  amount: number;
  docDate: string;
  /** Where the money went or came from. Defaults to cash. */
  account?: MoneyAccount;
  /** Bills the shopkeeper chose to settle first. Whatever is left goes to the oldest open bills. */
  allocations?: Allocation[];
  /** Makes ids for the payment's bill matches. Defaults to the platform's random UUID where there is one. */
  newId?: () => string;
}

/** What a memo did to item stock and to one party's balance on this phone. */
interface Effect {
  stock: [itemId: string, delta: number][];
  party: [partyId: string, delta: number] | null;
}

const NO_EFFECT: Effect = { stock: [], party: null };

const negate = (e: Effect): Effect => ({
  stock: e.stock.map(([id, d]) => [id, -d]),
  party: e.party ? [e.party[0], -e.party[1]] : null,
});

export interface MemoRow {
  id: string;
  type: string;
  series: string;
  number: number;
  docDate: string;
  party: string | null;
  /** Discount on the whole memo, in poisha. */
  discount: number;
  total: number;
  paid: number;
  /** posted, or reversed once cancelled. */
  status: string;
  partyId: string | null;
  /** The party's balance on this phone right now (positive: they owe the shop). */
  partyBalance: number | null;
}

export interface MemoLine {
  itemId: string;
  name: string;
  qtyMilli: number;
  rate: number;
  /** Discount taken off this line, in poisha. */
  discount: number;
  amount: number;
}

export interface RejectedChange {
  seq: number;
  change: Change;
  /** The server's reason, such as duplicate_number, overpaid or totals_mismatch. */
  code: string;
  fields: Record<string, string[]> | null;
  createdAt: string;
}

export interface ItemHistoryRow {
  documentId: string;
  type: string;
  series: string;
  number: number;
  docDate: string;
  party: string | null;
  stockDeltaMilli: number;
  rate: number;
  amount: number;
}

export interface StockedItem {
  id: string;
  name: string;
  code: string | null;
  price: number;
  cost: number;
  stockMilli: number;
}

/** The phone's local database: the shop's data, the pull cursor and the outbox. */
export class SqlStore {
  constructor(private readonly db: SqlDb, private readonly now: () => Date = () => new Date()) {}

  async init(): Promise<void> {
    await this.db.exec(SCHEMA_SQL);
    // an older database keeps its tables, so add any column it is missing
    for (const { table, column, type } of ADDED_COLUMNS) {
      const cols = await this.db.all<{ name: string }>(`PRAGMA table_info(${table})`);
      if (!cols.some((c) => c.name === column)) await this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  }

  async getCursor(): Promise<number> {
    const rows = await this.db.all<{ value: string }>(`SELECT value FROM meta WHERE key = 'cursor'`);
    return rows[0] ? Number(rows[0].value) : 0;
  }

  async enqueue(change: Change): Promise<void> {
    await this.db.run(`INSERT INTO outbox (change, created_at) VALUES (?, ?)`, [JSON.stringify(change), this.now().toISOString()]);
  }

  async pending(limit: number): Promise<OutboxEntry[]> {
    const rows = await this.db.all<{ seq: number; change: string; attempts: number }>(
      `SELECT seq, change, attempts FROM outbox WHERE status = 'pending' ORDER BY seq LIMIT ?`, [limit],
    );
    return rows.map((r) => ({ seq: r.seq, change: JSON.parse(r.change) as Change, attempts: r.attempts }));
  }

  /** Applies the server's answer for a batch: finished changes leave the outbox, rejected ones are kept for the owner. */
  async settle(entries: OutboxEntry[], results: PushResult[]): Promise<{ done: number; rejected: number }> {
    let done = 0;
    let rejected = 0;
    await this.db.transaction(async () => {
      for (const [i, entry] of entries.entries()) {
        const result = results[i];
        if (!result || result.id !== entry.change.data.id) {
          throw new Error('Push results do not match the batch');
        }
        if (result.status === 'rejected') {
          rejected++;
          await this.db.run(
            `UPDATE outbox SET status = 'failed', error_code = ?, error_fields = ?, attempts = attempts + 1 WHERE seq = ?`,
            [result.code ?? 'unknown', result.fields ? JSON.stringify(result.fields) : null, entry.seq],
          );
        } else {
          done++;
          await this.db.run(`DELETE FROM outbox WHERE seq = ?`, [entry.seq]);
        }
      }
    });
    return { done, rejected };
  }

  /** Changes the server refused, oldest first, with the reason it gave. They stay here until the owner decides. */
  async listRejected(): Promise<RejectedChange[]> {
    const rows = await this.db.all<{ seq: number; change: string; error_code: string | null; error_fields: string | null; created_at: string }>(
      `SELECT seq, change, error_code, error_fields, created_at FROM outbox WHERE status = 'failed' ORDER BY seq`,
    );
    return rows.map((r) => ({
      seq: r.seq,
      change: JSON.parse(r.change) as Change,
      code: r.error_code ?? 'unknown',
      fields: r.error_fields ? (JSON.parse(r.error_fields) as Record<string, string[]>) : null,
      createdAt: r.created_at,
    }));
  }

  private async failedEntry(seq: number): Promise<{ change: Change; code: string | null }> {
    const row = (await this.db.all<{ change: string; error_code: string | null }>(
      `SELECT change, error_code FROM outbox WHERE seq = ? AND status = 'failed'`,
      [seq],
    ))[0];
    if (!row) throw new Error('That change is not waiting for a decision');
    return { change: JSON.parse(row.change) as Change, code: row.error_code };
  }

  /**
   * Gives up on a rejected change and takes back what it did on this phone: stock, the customer's or
   * supplier's balance, and the memo itself, which is kept but marked rejected so reports and histories skip it.
   * Edits to items and customers have nothing to take back; they only leave the list.
   * (A purchase's new cost price is not restored: the phone never kept the old one.)
   */
  async discardRejected(seq: number): Promise<void> {
    await this.db.transaction(async () => {
      const { change, code } = await this.failedEntry(seq);
      const id = change.data.id as string;

      // Local figures always include this change's effect (see reapplyQueuedEffects), so taking it back is exact.
      const effect = await this.effectOf(change);
      for (const [itemId, delta] of effect.stock) {
        await this.db.run(`UPDATE item_stock SET qty_milli = qty_milli - ? WHERE item_id = ?`, [delta, itemId]);
      }
      if (effect.party) {
        await this.db.run(`UPDATE parties SET balance = balance - ? WHERE id = ?`, [effect.party[1], effect.party[0]]);
      }
      if (change.table === 'reverse') {
        // The cancellation was refused, so the reversal memo is the rejected one. The original stands again,
        // unless the refusal was "already cancelled" (another phone got there first): then the server's
        // word is that it is cancelled, and the pull has already marked it so.
        if (code !== 'already_reversed') {
          await this.db.run(`UPDATE documents SET status = 'posted' WHERE id = ?`, [change.data.target_id as string]);
        }
        await this.db.run(`UPDATE documents SET status = 'rejected' WHERE id = ?`, [id]);
      } else if (change.table !== 'items' && change.table !== 'parties') {
        await this.db.run(`UPDATE documents SET status = 'rejected' WHERE id = ?`, [id]);
      }
      await this.db.run(`UPDATE outbox SET status = 'discarded' WHERE seq = ?`, [seq]);
    });
  }

  /**
   * For a memo the server refused because another phone already used its number: take the next free
   * number and send it again. Returns the new number.
   */
  async retryWithNewNumber(seq: number): Promise<number> {
    let number = 0;
    await this.db.transaction(async () => {
      const { change, code } = await this.failedEntry(seq);
      if (code !== 'duplicate_number') throw new Error('Only a duplicate memo number can be fixed by renumbering');
      const data = change.data as { id: string; series: string; number: number };
      number = await this.nextNumber(data.series);
      data.number = number;
      await this.db.run(`UPDATE documents SET number = ? WHERE id = ?`, [number, data.id]);
      await this.db.run(
        `UPDATE outbox SET change = ?, status = 'pending', error_code = NULL, error_fields = NULL WHERE seq = ?`,
        [JSON.stringify(change), seq],
      );
    });
    return number;
  }

  async bumpAttempts(entries: OutboxEntry[]): Promise<void> {
    for (const e of entries) await this.db.run(`UPDATE outbox SET attempts = attempts + 1 WHERE seq = ?`, [e.seq]);
  }

  async status(): Promise<SyncStatus> {
    const rows = await this.db.all<{ status: string; n: number }>(`SELECT status, COUNT(*) AS n FROM outbox GROUP BY status`);
    const count = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
    return { pending: count('pending'), failed: count('failed') };
  }

  /** Writes the server's rows and the new cursor together, so a crash never leaves them out of step. */
  async applyPull(changes: Record<string, Record<string, unknown>[]>, cursor: number): Promise<number> {
    let rows = 0;
    await this.db.transaction(async () => {
      // the server may have matched a payment differently (another phone paid a bill first): its rows win
      const pulledPayments = [...new Set((changes.payment_allocations ?? []).map((r) => String(r.payment_id)))];
      if (pulledPayments.length > 0) {
        await this.db.run(
          `DELETE FROM payment_allocations WHERE payment_id IN (${pulledPayments.map(() => '?').join(', ')})`,
          pulledPayments,
        );
      }
      for (const [name, spec] of Object.entries(PULL_TABLES)) {
        for (const row of changes[name] ?? []) {
          const cols = [...spec.columns, ...(spec.soft ? ['deleted'] : [])];
          const values = cols.map((c) => this.pullValue(c, row));
          const updates = cols.filter((c) => c !== spec.key).map((c) => `${c} = excluded.${c}`).join(', ');
          await this.db.run(
            `INSERT INTO ${spec.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})
             ON CONFLICT(${spec.key}) DO UPDATE SET ${updates}`,
            values,
          );
          rows++;
        }
      }
      await this.reapplyQueuedEffects(
        new Set((changes.parties ?? []).map((r) => String(r.id))),
        new Set((changes.item_stock ?? []).map((r) => String(r.item_id))),
      );
      await this.db.run(`INSERT INTO meta (key, value) VALUES ('cursor', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [String(cursor)]);
    });
    return rows;
  }

  /**
   * A pull replaces a balance or stock row with the server's value, which knows nothing of memos still
   * waiting here (unsent, or refused and awaiting a decision). Put their effect back on the rows that were
   * just replaced, so what the phone shows is always the server's figure plus what is still outstanding.
   */
  private async reapplyQueuedEffects(partyIds: Set<string>, itemIds: Set<string>): Promise<void> {
    if (partyIds.size === 0 && itemIds.size === 0) return;
    const queued = await this.db.all<{ change: string }>(`SELECT change FROM outbox WHERE status IN ('pending', 'failed') ORDER BY seq`);
    for (const row of queued) {
      const effect = await this.effectOf(JSON.parse(row.change) as Change);
      for (const [itemId, delta] of effect.stock) {
        if (itemIds.has(itemId)) await this.db.run(`UPDATE item_stock SET qty_milli = qty_milli + ? WHERE item_id = ?`, [delta, itemId]);
      }
      if (effect.party && partyIds.has(effect.party[0])) {
        await this.db.run(`UPDATE parties SET balance = balance + ? WHERE id = ?`, [effect.party[1], effect.party[0]]);
      }
    }
  }

  /**
   * What a saved memo did to stock and to a customer's or supplier's balance on this phone, read back from
   * the memo's own rows. Items and customers themselves change no figures.
   */
  private async effectOf(change: Change): Promise<Effect> {
    switch (change.table) {
      case 'items':
      case 'parties':
        return NO_EFFECT;
      case 'reverse': {
        // a reversal does the opposite of the memo it cancels
        const target = await this.effectOfDocument(change.data.target_id as string);
        return negate(target);
      }
      default:
        return this.effectOfDocument(change.data.id as string);
    }
  }

  /** The effect of a stored memo on stock and on its party's balance, worked out from its own rows. */
  private async effectOfDocument(documentId: string): Promise<Effect> {
    const doc = (await this.db.all<{ type: string; party_id: string | null; total: number; paid: number }>(
      `SELECT type, party_id, total, paid FROM documents WHERE id = ?`,
      [documentId],
    ))[0];
    if (!doc) return NO_EFFECT;

    const lines = await this.db.all<{ item_id: string; qty_milli: number }>(
      `SELECT item_id, qty_milli FROM document_lines WHERE document_id = ?`,
      [documentId],
    );
    // stock goes out for a sale and in for a purchase; a count's lines already carry their own sign
    const sign = doc.type === 'sale' ? -1 : 1;
    const stock = lines.map((l): [string, number] => [l.item_id, sign * l.qty_milli]);

    const due = doc.total - doc.paid;
    const balance =
      doc.type === 'sale' ? due : doc.type === 'purchase' ? -due
      : doc.type === 'payment_in' ? -doc.total : doc.type === 'payment_out' ? doc.total : 0;
    return { stock, party: doc.party_id && balance !== 0 ? [doc.party_id, balance] : null };
  }

  private pullValue(column: string, row: Record<string, unknown>): SqlValue {
    if (column === 'deleted') return row.deleted_at ? 1 : 0;
    const v = row[column];
    if (v === undefined || v === null) return null;
    if (column === 'doc_date') return String(v).slice(0, 10);
    return typeof v === 'number' ? v : String(v);
  }

  /**
   * Saves a sale on the phone first: the memo, its lines, stock and the party's due change at once,
   * and the sale joins the outbox in the same transaction. Nothing the shopkeeper typed can be lost.
   */
  async saveSale(change: SaleChange): Promise<void> {
    const d = change.data;
    await this.db.transaction(async () => {
      let subtotal = 0;
      const costs = new Map<string, number>();
      for (const l of d.lines) {
        const item = (await this.db.all<{ cost: number }>(`SELECT cost FROM items WHERE id = ?`, [l.item_id]))[0];
        costs.set(l.id, item?.cost ?? 0);
        subtotal += lineAmount(l.qty_milli, l.rate) - l.discount;
      }

      await this.db.run(
        `INSERT INTO documents (id, type, series, number, party_id, doc_date, subtotal, discount, total, paid, status, revision, version)
         VALUES (?, 'sale', ?, ?, ?, ?, ?, ?, ?, ?, 'posted', 1, 0)`,
        [d.id, d.series, d.number, d.party_id, d.doc_date, subtotal, d.discount, d.total, d.paid],
      );

      for (const l of d.lines) {
        await this.db.run(
          `INSERT INTO document_lines (id, document_id, item_id, qty_milli, rate, discount, amount, unit_cost, version)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
          [l.id, d.id, l.item_id, l.qty_milli, l.rate, l.discount, lineAmount(l.qty_milli, l.rate) - l.discount, costs.get(l.id) ?? 0],
        );
        // Stock may go negative: a sale is never blocked. The server value replaces this on the next pull.
        await this.db.run(
          `INSERT INTO item_stock (item_id, qty_milli, version) VALUES (?, ?, 0)
           ON CONFLICT(item_id) DO UPDATE SET qty_milli = qty_milli - ?`,
          [l.item_id, -l.qty_milli, l.qty_milli],
        );
      }

      const due = d.total - d.paid;
      if (due > 0 && d.party_id) {
        await this.db.run(`UPDATE parties SET balance = balance + ? WHERE id = ?`, [due, d.party_id]);
      }

      await this.enqueue(change as unknown as Change);
    });
  }

  /**
   * Saves stock bought from a supplier on the phone first: the purchase memo, its lines, the added stock,
   * each item's new cost (the latest buying price) and what is owed to the supplier, then queues it.
   * A supplier's balance goes negative when the shop owes them.
   */
  async savePurchase(change: PurchaseChange): Promise<void> {
    const d = change.data;
    await this.db.transaction(async () => {
      let total = 0;
      for (const l of d.lines) total += lineAmount(l.qty_milli, l.rate);

      await this.db.run(
        `INSERT INTO documents (id, type, series, number, party_id, doc_date, subtotal, discount, total, paid, status, revision, version)
         VALUES (?, 'purchase', ?, ?, ?, ?, ?, 0, ?, ?, 'posted', 1, 0)`,
        [d.id, d.series, d.number, d.party_id, d.doc_date, total, total, d.paid],
      );

      for (const l of d.lines) {
        await this.db.run(
          `INSERT INTO document_lines (id, document_id, item_id, qty_milli, rate, discount, amount, unit_cost, version)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?, 0)`,
          [l.id, d.id, l.item_id, l.qty_milli, l.rate, lineAmount(l.qty_milli, l.rate), l.rate],
        );
        await this.db.run(
          `INSERT INTO item_stock (item_id, qty_milli, version) VALUES (?, ?, 0)
           ON CONFLICT(item_id) DO UPDATE SET qty_milli = qty_milli + ?`,
          [l.item_id, l.qty_milli, l.qty_milli],
        );
        await this.db.run(`UPDATE items SET cost = ? WHERE id = ?`, [l.rate, l.item_id]);
      }

      const due = total - d.paid;
      if (due > 0 && d.party_id) {
        await this.db.run(`UPDATE parties SET balance = balance - ? WHERE id = ?`, [due, d.party_id]);
      }

      await this.enqueue(change as unknown as Change);
    });
  }

  /**
   * Records money received from a customer against what they owe. Saved on the phone first, like a sale:
   * the receipt document, the lower balance and the outbox entry happen in one transaction.
   * Returns the receipt number (series 'R').
   */
  savePaymentIn(p: PaymentInput): Promise<number> {
    return this.recordPayment('payment_in', 'R', -p.amount, p);
  }

  /**
   * Records money paid to a supplier against what the shop owes them (series 'S'). The supplier's
   * balance is negative while the shop owes, so paying moves it back up toward zero.
   */
  savePaymentOut(p: PaymentInput): Promise<number> {
    return this.recordPayment('payment_out', 'S', p.amount, p);
  }

  /** Money spent running the shop (series 'E'), paid from one money account. Returns the memo number. */
  async saveExpense(e: { id: string; amount: number; docDate: string; account: MoneyAccount; category: ExpenseCategory; note?: string | null }): Promise<number> {
    if (!Number.isInteger(e.amount) || e.amount <= 0) throw new Error('Expense must be a positive whole amount in poisha');
    if (!EXPENSE_CATEGORIES.includes(e.category)) throw new Error('Unknown expense category');
    return this.recordMoney('expense', 'E', { id: e.id, total: e.amount, docDate: e.docDate, account: e.account, category: e.category, note: e.note ?? null });
  }

  /** Money moved between two of the shop's own accounts (series 'T'), such as cash put in the bank. */
  async saveTransfer(t: { id: string; amount: number; docDate: string; from: MoneyAccount; to: MoneyAccount; note?: string | null }): Promise<number> {
    if (!Number.isInteger(t.amount) || t.amount <= 0) throw new Error('Transfer must be a positive whole amount in poisha');
    if (t.from === t.to) throw new Error('A transfer needs two different accounts');
    return this.recordMoney('transfer', 'T', { id: t.id, total: t.amount, docDate: t.docDate, account: t.from, toAccount: t.to, note: t.note ?? null });
  }

  /**
   * Money added to or taken from an account that is not a sale, purchase or expense (series 'K'): the opening
   * balance, or the owner putting money in or taking it out. A positive amount adds, a negative one removes.
   */
  async saveMoneyAdjust(a: { id: string; amount: number; docDate: string; account: MoneyAccount; note?: string | null }): Promise<number> {
    if (!Number.isInteger(a.amount) || a.amount === 0) throw new Error('Adjustment must be a non-zero whole amount in poisha');
    return this.recordMoney('money_adjust', 'K', { id: a.id, total: a.amount, docDate: a.docDate, account: a.account, note: a.note ?? null });
  }

  private async recordMoney(
    table: 'expense' | 'transfer' | 'money_adjust',
    series: string,
    m: { id: string; total: number; docDate: string; account: string; toAccount?: string; category?: string; note: string | null },
  ): Promise<number> {
    if (!isMoneyAccount(m.account) || (m.toAccount !== undefined && !isMoneyAccount(m.toAccount))) throw new Error('Unknown money account');
    let number = 0;
    await this.db.transaction(async () => {
      number = await this.nextNumber(series);
      await this.db.run(
        `INSERT INTO documents (id, type, series, number, party_id, doc_date, subtotal, discount, total, paid, status, revision, version, account, to_account, category, note)
         VALUES (?, ?, ?, ?, NULL, ?, 0, 0, ?, 0, 'posted', 1, 0, ?, ?, ?, ?)`,
        [m.id, table, series, number, m.docDate, m.total, m.account, m.toAccount ?? null, m.category ?? null, m.note],
      );
      const data: Change['data'] = { id: m.id, series, number, doc_date: m.docDate, total: m.total, account: m.account };
      if (m.toAccount !== undefined) data.to_account = m.toAccount;
      if (m.category !== undefined) data.category = m.category;
      if (m.note) data.note = m.note;
      await this.enqueue({ table, data });
    });
    return number;
  }

  /**
   * Saves a stock count. Each line is the difference found (counted minus shown), so a sale made on another
   * phone before this syncs still lands correctly. Stock moves at once on the phone, valued at each item's cost.
   * Returns the document number (series 'J').
   */
  async saveStockAdjustment(a: {
    id: string;
    docDate: string;
    lines: { id: string; itemId: string; deltaMilli: number }[];
  }): Promise<number> {
    if (a.lines.length === 0) throw new Error('Nothing to adjust');
    if (a.lines.some((l) => !Number.isInteger(l.deltaMilli) || l.deltaMilli === 0)) throw new Error('Each difference must be a non-zero whole number');
    let number = 0;
    await this.db.transaction(async () => {
      number = await this.nextNumber('J');
      let net = 0;
      const rows: { l: (typeof a.lines)[number]; cost: number; value: number }[] = [];
      for (const l of a.lines) {
        const item = (await this.db.all<{ cost: number }>(`SELECT cost FROM items WHERE id = ?`, [l.itemId]))[0];
        if (!item) throw new Error('Unknown item');
        const value = lineAmount(Math.abs(l.deltaMilli), item.cost) * Math.sign(l.deltaMilli);
        net += value;
        rows.push({ l, cost: item.cost, value });
      }

      await this.db.run(
        `INSERT INTO documents (id, type, series, number, party_id, doc_date, subtotal, discount, total, paid, status, revision, version)
         VALUES (?, 'stock_adjustment', 'J', ?, NULL, ?, ?, 0, ?, 0, 'posted', 1, 0)`,
        [a.id, number, a.docDate, Math.abs(net), Math.abs(net)],
      );
      for (const { l, cost, value } of rows) {
        await this.db.run(
          `INSERT INTO document_lines (id, document_id, item_id, qty_milli, rate, discount, amount, unit_cost, version)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?, 0)`,
          [l.id, a.id, l.itemId, l.deltaMilli, cost, value, cost],
        );
        await this.db.run(
          `INSERT INTO item_stock (item_id, qty_milli, version) VALUES (?, ?, 0)
           ON CONFLICT(item_id) DO UPDATE SET qty_milli = qty_milli + ?`,
          [l.itemId, l.deltaMilli, l.deltaMilli],
        );
      }
      await this.enqueue({
        table: 'stock_adjust',
        data: {
          id: a.id, series: 'J', number, doc_date: a.docDate,
          lines: a.lines.map((l) => ({ id: l.id, item_id: l.itemId, qty_milli: l.deltaMilli })),
        },
      });
    });
    return number;
  }

  /** One transaction: the document, the party's balance change and the outbox entry. Returns the document number. */
  private async recordPayment(
    table: 'payment_in' | 'payment_out',
    series: string,
    balanceDelta: number,
    p: PaymentInput,
  ): Promise<number> {
    if (!Number.isInteger(p.amount) || p.amount <= 0) throw new Error('Payment must be a positive whole amount in poisha');
    const account = p.account ?? 'cash';
    if (!isMoneyAccount(account)) throw new Error('Unknown money account');
    const newId = p.newId ?? (() => {
      const id = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID?.();
      if (!id) throw new Error('Pass newId: this platform has no random UUID');
      return id;
    });
    let number = 0;
    await this.db.transaction(async () => {
      number = await this.nextNumber(series);
      await this.db.run(
        `INSERT INTO documents (id, type, series, number, party_id, doc_date, subtotal, discount, total, paid, status, revision, version, account)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'posted', 1, 0, ?)`,
        [p.id, table, series, number, p.partyId, p.docDate, p.amount, p.amount, p.amount, account],
      );
      const bills = await this.openBills(p.partyId, table === 'payment_in' ? 'sale' : 'purchase');
      const plan = planAllocation(bills.map((b) => ({ id: b.id, open: b.open })), p.amount, p.allocations ?? []);
      const allocations = plan.map((a) => ({ id: newId(), bill_id: a.billId, amount: a.amount }));
      for (const a of allocations) {
        await this.db.run(
          `INSERT INTO payment_allocations (id, payment_id, bill_id, amount, version) VALUES (?, ?, ?, ?, 0)`,
          [a.id, p.id, a.bill_id, a.amount],
        );
      }
      await this.db.run(`UPDATE parties SET balance = balance + ? WHERE id = ?`, [balanceDelta, p.partyId]);
      await this.enqueue({
        table,
        data: { id: p.id, series, number, party_id: p.partyId, doc_date: p.docDate, total: p.amount, account, allocations },
      });
    });
    return number;
  }

  /**
   * Cancels a memo without erasing it. On the phone the memo is marked reversed and its effect is taken
   * back at once (stock, and the customer's or supplier's balance); a reversal memo (series 'X') is saved
   * and queued so the server posts the matching opposite entries. Returns the reversal's number.
   * Only an ordinary posted memo can be cancelled, and only once.
   */
  async reverseDocument(p: { id: string; targetId: string; docDate: string }): Promise<number> {
    let number = 0;
    await this.db.transaction(async () => {
      const target = (await this.db.all<{ type: string; party_id: string | null; total: number; status: string }>(
        `SELECT type, party_id, total, status FROM documents WHERE id = ?`,
        [p.targetId],
      ))[0];
      if (!target) throw new Error('Unknown memo');
      if (target.status !== 'posted') throw new Error('This memo is already cancelled');
      if (!['sale', 'purchase', 'payment_in', 'payment_out', 'stock_adjustment', 'expense', 'transfer', 'money_adjust'].includes(target.type)) {
        throw new Error('This kind of memo cannot be cancelled');
      }

      const effect = negate(await this.effectOfDocument(p.targetId));
      for (const [itemId, delta] of effect.stock) {
        await this.db.run(
          `INSERT INTO item_stock (item_id, qty_milli, version) VALUES (?, ?, 0)
           ON CONFLICT(item_id) DO UPDATE SET qty_milli = qty_milli + ?`,
          [itemId, delta, delta],
        );
      }
      if (effect.party) {
        await this.db.run(`UPDATE parties SET balance = balance + ? WHERE id = ?`, [effect.party[1], effect.party[0]]);
      }

      number = await this.nextNumber('X');
      await this.db.run(`UPDATE documents SET status = 'reversed' WHERE id = ?`, [p.targetId]);
      await this.db.run(
        `INSERT INTO documents (id, type, series, number, party_id, doc_date, subtotal, discount, total, paid, status, revision, version)
         VALUES (?, 'reversal', 'X', ?, ?, ?, 0, 0, ?, 0, 'posted', 1, 0)`,
        [p.id, number, target.party_id, p.docDate, target.total],
      );
      await this.enqueue({
        table: 'reverse',
        data: { id: p.id, series: 'X', number, doc_date: p.docDate, target_id: p.targetId },
      });
    });
    return number;
  }

  /**
   * A party's bills that still have money owing, oldest first: sales for a customer, purchases for a
   * supplier. What is owed is the bill's due less every posted payment matched to it.
   */
  async openBills(partyId: string, type: 'sale' | 'purchase'): Promise<OpenBillRow[]> {
    const rows = await this.db.all<{ id: string; series: string; number: number; doc_date: string; total: number; open: number }>(
      `SELECT d.id, d.series, d.number, d.doc_date, d.total,
              d.total - d.paid - COALESCE((SELECT SUM(a.amount) FROM payment_allocations a
                JOIN documents p ON p.id = a.payment_id WHERE a.bill_id = d.id AND p.status = 'posted'), 0) AS open
       FROM documents d
       WHERE d.party_id = ? AND d.type = ? AND d.status = 'posted'
       ORDER BY d.doc_date, d.id`,
      [partyId, type],
    );
    return rows
      .filter((r) => r.open > 0)
      .map((r) => ({ id: r.id, series: r.series, number: r.number, docDate: r.doc_date, total: r.total, open: r.open }));
  }

  /** One day's memos, newest number first. Cancelled ones are included and marked; the cancelling memos themselves are not. */
  async listMemos(date: string): Promise<MemoRow[]> {
    const rows = await this.db.all<{
      id: string; type: string; series: string; number: number; doc_date: string; party: string | null;
      total: number; paid: number; status: string; party_id: string | null; balance: number | null; discount: number;
    }>(
      `SELECT d.id, d.type, d.series, d.number, d.doc_date, p.name AS party, d.discount, d.total, d.paid, d.status,
              d.party_id, p.balance
       FROM documents d LEFT JOIN parties p ON p.id = d.party_id
       WHERE d.doc_date = ? AND d.type != 'reversal' AND d.status IN ('posted', 'reversed')
       ORDER BY d.series, d.number DESC`,
      [date],
    );
    return rows.map((r) => ({
      id: r.id, type: r.type, series: r.series, number: r.number, docDate: r.doc_date, party: r.party,
      discount: r.discount, total: r.total, paid: r.paid, status: r.status, partyId: r.party_id, partyBalance: r.balance,
    }));
  }

  /** The lines of one memo, with item names. */
  async memoLines(documentId: string): Promise<MemoLine[]> {
    const rows = await this.db.all<{ item_id: string; name: string | null; qty_milli: number; rate: number; discount: number; amount: number }>(
      `SELECT l.item_id, i.name, l.qty_milli, l.rate, l.discount, l.amount
       FROM document_lines l LEFT JOIN items i ON i.id = l.item_id
       WHERE l.document_id = ? ORDER BY l.rowid`,
      [documentId],
    );
    return rows.map((r) => ({ itemId: r.item_id, name: r.name ?? '', qtyMilli: r.qty_milli, rate: r.rate, discount: r.discount, amount: r.amount }));
  }

  /** Creates or changes an item on the phone and queues it for the server (last write wins, field by field). */
  async saveItem(item: { id: string; name: string; code?: string | null; unit?: string; cost?: number; price?: number }): Promise<void> {
    await this.db.transaction(async () => {
      // Editing without naming a unit keeps the one the item already has.
      const existing = (await this.db.all<{ unit: string | null }>(`SELECT unit FROM items WHERE id = ?`, [item.id]))[0];
      const unit = item.unit ?? existing?.unit ?? 'pc';
      await this.db.run(
        `INSERT INTO items (id, name, code, unit, cost, price, version, deleted) VALUES (?, ?, ?, ?, ?, ?, 0, 0)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, code = excluded.code, unit = excluded.unit,
           cost = excluded.cost, price = excluded.price`,
        [item.id, item.name, item.code ?? null, unit, item.cost ?? 0, item.price ?? 0],
      );
      await this.enqueue({
        table: 'items',
        data: { id: item.id, name: item.name, code: item.code ?? null, unit, cost: item.cost ?? 0, price: item.price ?? 0 },
      });
    });
  }

  /** Creates or renames a customer on the phone and queues it. The balance is owned by sales and payments, never sent from here. */
  async saveParty(party: { id: string; name: string; phone?: string | null; kind?: string }): Promise<void> {
    await this.db.transaction(async () => {
      await this.db.run(
        `INSERT INTO parties (id, name, phone_e164, kind, balance, version, deleted) VALUES (?, ?, ?, ?, 0, 0, 0)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, phone_e164 = excluded.phone_e164`,
        [party.id, party.name, party.phone ?? null, party.kind ?? 'customer'],
      );
      await this.enqueue({
        table: 'parties',
        data: { id: party.id, name: party.name, phone_e164: party.phone ?? null, kind: party.kind ?? 'customer' },
      });
    });
  }

  /** Customers, with what each one owes the shop (poisha). */
  async listParties(): Promise<{ id: string; name: string; phone: string | null; balance: number; kind: string }[]> {
    const rows = await this.db.all<{ id: string; name: string; phone_e164: string | null; balance: number; kind: string | null }>(
      `SELECT id, name, phone_e164, balance, kind FROM parties WHERE deleted = 0 ORDER BY name`,
    );
    return rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone_e164, balance: r.balance, kind: r.kind ?? 'customer' }));
  }

  dailyReport(date: string): Promise<DailyReport> {
    return dailyReport(this.db, date);
  }

  outstanding(): Promise<Outstanding> {
    return outstanding(this.db);
  }

  partyStatement(partyId: string, range: { from?: string | null; to?: string | null } = {}): Promise<PartyStatement> {
    return partyStatement(this.db, partyId, range);
  }

  moneyBalances(): Promise<Record<MoneyAccount, number>> {
    return moneyBalances(this.db);
  }

  cashBook(date: string): Promise<CashBook> {
    return cashBook(this.db, date);
  }

  async itemCount(): Promise<number> {
    return (await this.db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM items`))[0]?.n ?? 0;
  }

  /**
   * Hides an item from the counter, or brings it back. Items are never erased: past sales and stock
   * history keep pointing at them. The change is queued so other phones hide it too.
   */
  async setItemHidden(id: string, hidden: boolean): Promise<void> {
    await this.db.transaction(async () => {
      const row = (
        await this.db.all<{ name: string; code: string | null; unit: string | null; cost: number; price: number }>(
          `SELECT name, code, unit, cost, price FROM items WHERE id = ?`,
          [id],
        )
      )[0];
      if (!row) throw new Error('Unknown item');
      await this.db.run(`UPDATE items SET deleted = ? WHERE id = ?`, [hidden ? 1 : 0, id]);
      await this.enqueue({
        table: 'items',
        data: { id, name: row.name, code: row.code, unit: row.unit ?? 'pc', cost: row.cost, price: row.price, deleted: hidden },
      });
    });
  }

  /** Items that were hidden, so they can be brought back. Same shape as listItems. */
  async listHiddenItems(): Promise<StockedItem[]> {
    const rows = await this.db.all<{ id: string; name: string; code: string | null; price: number; cost: number; stock: number | null }>(
      `SELECT i.id, i.name, i.code, i.price, i.cost, s.qty_milli AS stock
       FROM items i LEFT JOIN item_stock s ON s.item_id = i.id
       WHERE i.deleted = 1 ORDER BY i.name`,
    );
    return rows.map((r) => ({ id: r.id, name: r.name, code: r.code, price: r.price, cost: r.cost, stockMilli: r.stock ?? 0 }));
  }

  /**
   * Every sale, purchase and stock count that touched an item, newest first. `stockDeltaMilli` is what each
   * did to stock: negative for a sale, positive for a purchase, signed for a count.
   */
  async itemHistory(itemId: string, limit = 100): Promise<ItemHistoryRow[]> {
    const rows = await this.db.all<{
      id: string; type: string; series: string; number: number; doc_date: string; party: string | null;
      qty_milli: number; rate: number; amount: number;
    }>(
      `SELECT d.id, d.type, d.series, d.number, d.doc_date, p.name AS party, l.qty_milli, l.rate, l.amount
       FROM document_lines l
       JOIN documents d ON d.id = l.document_id
       LEFT JOIN parties p ON p.id = d.party_id
       WHERE l.item_id = ? AND d.status = 'posted'
       ORDER BY d.doc_date DESC, d.series, d.number DESC
       LIMIT ?`,
      [itemId, limit],
    );
    return rows.map((r) => ({
      documentId: r.id,
      type: r.type,
      series: r.series,
      number: r.number,
      docDate: r.doc_date,
      party: r.party,
      stockDeltaMilli: r.type === 'sale' ? -r.qty_milli : r.qty_milli,
      rate: r.rate,
      amount: r.amount,
    }));
  }

  /** Items for the counter, with stock. Removed items are hidden. */
  async listItems(): Promise<StockedItem[]> {
    const rows = await this.db.all<{ id: string; name: string; code: string | null; price: number; cost: number; stock: number | null }>(
      `SELECT i.id, i.name, i.code, i.price, i.cost, s.qty_milli AS stock
       FROM items i LEFT JOIN item_stock s ON s.item_id = i.id
       WHERE i.deleted = 0 ORDER BY i.name`,
    );
    return rows.map((r) => ({ id: r.id, name: r.name, code: r.code, price: r.price, cost: r.cost, stockMilli: r.stock ?? 0 }));
  }

  async nextNumber(series: string): Promise<number> {
    const rows = await this.db.all<{ n: number | null }>(`SELECT MAX(number) AS n FROM documents WHERE series = ?`, [series]);
    return (rows[0]?.n ?? 0) + 1;
  }
}
