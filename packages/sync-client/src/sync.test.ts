import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSyncEngine, retryDelayMs } from './engine';
import { SqlStore, type SaleChange } from './store';
import { openNodeSqlite } from './testing/node-sqlite';
import type { Change, PullResponse, PushResult, SqlDb, SyncApi } from './types';

const ITEM = '01930000-0000-7000-8000-000000000001';
const PARTY = '01930000-0000-7000-8000-0000000000a1';

let db: SqlDb;
let store: SqlStore;

const sale = (id: string, number: number, over: Partial<SaleChange['data']> = {}): SaleChange => ({
  table: 'sale',
  data: {
    id, series: 'A', number, party_id: PARTY, doc_date: '2026-12-13', discount: 0, paid: 30000, total: 87500,
    lines: [{ id: `${id}-l1`, item_id: ITEM, qty_milli: 2500, rate: 35000, discount: 0 }],
    ...over,
  },
});

const ok = (changes: Change[]): PushResult[] =>
  changes.map((c) => ({ id: c.data.id, table: c.table, status: 'applied' as const }));

const emptyPull = (cursor = 0): PullResponse => ({ cursor, has_more: false, changes: {} });

function fakeApi(over: Partial<SyncApi> = {}): SyncApi & { push: ReturnType<typeof vi.fn>; pull: ReturnType<typeof vi.fn> } {
  return {
    push: vi.fn(async (changes: Change[]) => ok(changes)),
    pull: vi.fn(async (cursor: number) => emptyPull(cursor)),
    ...over,
  } as never;
}

async function seedShop() {
  await store.applyPull(
    {
      items: [{ id: ITEM, name: 'Clutch plate', code: '22201', unit: 'pc', cost: 20000, price: 35000, version: 1, deleted_at: null }],
      parties: [{ id: PARTY, name: 'Rahim', phone_e164: null, kind: 'customer', balance: 0, version: 2, deleted_at: null }],
      item_stock: [{ item_id: ITEM, qty_milli: 10000, version: 3 }],
    },
    3,
  );
}

beforeEach(async () => {
  db = openNodeSqlite();
  store = new SqlStore(db, () => new Date('2026-12-13T10:00:00Z'));
  await store.init();
  await seedShop();
});

describe('saving a sale on the phone', () => {
  it('writes memo, lines, stock, due and outbox together', async () => {
    await store.saveSale(sale('doc-1', 1));

    expect(await db.all(`SELECT total, subtotal, paid FROM documents`)).toEqual([{ total: 87500, subtotal: 87500, paid: 30000 }]);
    expect(await db.all(`SELECT amount, unit_cost FROM document_lines`)).toEqual([{ amount: 87500, unit_cost: 20000 }]);
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 7500 }]);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: 57500 }]);
    expect(await store.status()).toEqual({ pending: 1, failed: 0 });
  });

  it('leaves nothing behind if any part fails', async () => {
    await store.saveSale(sale('doc-1', 1));
    await expect(store.saveSale(sale('doc-1', 2))).rejects.toThrow(); // same id again

    expect(await db.all(`SELECT id FROM documents`)).toHaveLength(1);
    expect(await store.status()).toEqual({ pending: 1, failed: 0 });
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 7500 }]);
  });

  it('lets stock go negative instead of blocking the sale', async () => {
    await store.saveSale(sale('doc-1', 1, { lines: [{ id: 'l', item_id: ITEM, qty_milli: 12000, rate: 35000, discount: 0 }], total: 420000, paid: 420000 }));
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: -2000 }]);
  });

  it('numbers memos per series', async () => {
    expect(await store.nextNumber('A')).toBe(1);
    await store.saveSale(sale('doc-1', 1));
    expect(await store.nextNumber('A')).toBe(2);
    expect(await store.nextNumber('B')).toBe(1);
  });

  it('saves an item locally and queues it', async () => {
    await store.saveItem({ id: '01930000-0000-7000-8000-0000000000b1', name: 'Spark plug', price: 28000, cost: 19000 });
    expect(await store.itemCount()).toBe(2);
    expect(await store.status()).toEqual({ pending: 1, failed: 0 });
    const [entry] = await store.pending(10);
    expect(entry!.change).toEqual({
      table: 'items',
      data: { id: '01930000-0000-7000-8000-0000000000b1', name: 'Spark plug', code: null, unit: 'pc', cost: 19000, price: 28000 },
    });
  });

  it('saves a customer locally, queues it, and lists balances', async () => {
    const id = '01930000-0000-7000-8000-0000000000c9';
    await store.saveParty({ id, name: 'Karim', phone: '+8801711111111' });
    await store.saveSale(sale('doc-1', 1)); // leaves Rahim owing 57500

    expect(await store.listParties()).toEqual([
      { id, name: 'Karim', phone: '+8801711111111', balance: 0, kind: 'customer' },
      { id: PARTY, name: 'Rahim', phone: null, balance: 57500, kind: 'customer' },
    ]);
    const [first] = await store.pending(10);
    expect(first!.change).toEqual({
      table: 'parties',
      data: { id, name: 'Karim', phone_e164: '+8801711111111', kind: 'customer' },
    });
  });

  it('records a payment from a customer: lowers the due and queues it', async () => {
    await store.saveSale(sale('doc-1', 1)); // Rahim owes 57500
    const number = await store.savePaymentIn({ id: 'pay-1', partyId: PARTY, amount: 20000, docDate: '2026-12-14' });

    expect(number).toBe(1);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: 37500 }]);
    expect(await store.nextNumber('R')).toBe(2);
    expect(await store.nextNumber('A')).toBe(2); // sales keep their own numbering
    const entries = await store.pending(10);
    expect(entries.at(-1)!.change).toEqual({
      table: 'payment_in',
      data: {
        id: 'pay-1', series: 'R', number: 1, party_id: PARTY, doc_date: '2026-12-14', total: 20000, account: 'cash',
        allocations: [{ id: expect.any(String), bill_id: 'doc-1', amount: 20000 }], // matched to the open sale
      },
    });
  });

  it('saves a purchase: adds stock, sets cost, records what the shop owes the supplier', async () => {
    await store.savePurchase({
      table: 'purchase',
      data: {
        id: 'buy-1', series: 'P', number: 1, party_id: PARTY, doc_date: '2026-12-14', paid: 100000, total: 210000,
        lines: [{ id: 'buy-1-l1', item_id: ITEM, qty_milli: 10000, rate: 21000 }],
      },
    });

    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 20000 }]); // 10 in stock + 10 bought
    expect(await db.all(`SELECT cost FROM items`)).toEqual([{ cost: 21000 }]);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: -110000 }]);
    expect(await db.all(`SELECT type, total, paid FROM documents`)).toEqual([{ type: 'purchase', total: 210000, paid: 100000 }]);
    expect(await store.nextNumber('P')).toBe(2);
    expect((await store.pending(10))[0]!.change.table).toBe('purchase');
  });

  it('leaves nothing behind when a purchase fails halfway', async () => {
    const data = { id: 'buy-1', series: 'P', number: 1, party_id: PARTY, doc_date: '2026-12-14', paid: 0, total: 20000, lines: [{ id: 'l', item_id: ITEM, qty_milli: 1000, rate: 20000 }] };
    await store.savePurchase({ table: 'purchase', data });
    await expect(store.savePurchase({ table: 'purchase', data })).rejects.toThrow(); // same id again
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 11000 }]);
    expect(await store.status()).toEqual({ pending: 1, failed: 0 });
  });

  it('pays a supplier: the shop owes less, and numbering is its own series', async () => {
    await store.savePurchase({
      table: 'purchase',
      data: { id: 'buy-1', series: 'P', number: 1, party_id: PARTY, doc_date: '2026-12-14', paid: 0, total: 20000, lines: [{ id: 'l', item_id: ITEM, qty_milli: 1000, rate: 20000 }] },
    });
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: -20000 }]);

    const number = await store.savePaymentOut({ id: 'out-1', partyId: PARTY, amount: 5000, docDate: '2026-12-15' });
    expect(number).toBe(1);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: -15000 }]);
    expect(await store.nextNumber('S')).toBe(2);
    expect(await store.nextNumber('R')).toBe(1); // customer receipts are untouched
    expect((await store.pending(10)).at(-1)!.change).toEqual({
      table: 'payment_out',
      data: {
        id: 'out-1', series: 'S', number: 1, party_id: PARTY, doc_date: '2026-12-15', total: 5000, account: 'cash',
        allocations: [{ id: expect.any(String), bill_id: 'buy-1', amount: 5000 }], // matched to the open purchase
      },
    });
  });

  it('saves a stock count: moves stock by the difference and queues it', async () => {
    const number = await store.saveStockAdjustment({ id: 'adj-1', docDate: '2026-12-16', lines: [{ id: 'adj-1-l1', itemId: ITEM, deltaMilli: -2000 }] });

    expect(number).toBe(1);
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 8000 }]); // 10 shown, 2 missing
    // 2 pieces at cost 20000 lost: the memo total is the value of the loss
    expect(await db.all(`SELECT type, total FROM documents`)).toEqual([{ type: 'stock_adjustment', total: 40000 }]);
    expect(await db.all(`SELECT qty_milli, amount FROM document_lines`)).toEqual([{ qty_milli: -2000, amount: -40000 }]);
    expect(await store.nextNumber('J')).toBe(2);
    expect((await store.pending(10))[0]!.change).toEqual({
      table: 'stock_adjust',
      data: { id: 'adj-1', series: 'J', number: 1, doc_date: '2026-12-16', lines: [{ id: 'adj-1-l1', item_id: ITEM, qty_milli: -2000 }] },
    });
  });

  it('refuses empty, zero or unknown-item counts and changes nothing', async () => {
    await expect(store.saveStockAdjustment({ id: 'a', docDate: '2026-12-16', lines: [] })).rejects.toThrow();
    await expect(store.saveStockAdjustment({ id: 'a', docDate: '2026-12-16', lines: [{ id: 'l', itemId: ITEM, deltaMilli: 0 }] })).rejects.toThrow();
    await expect(store.saveStockAdjustment({ id: 'a', docDate: '2026-12-16', lines: [{ id: 'l', itemId: 'nope', deltaMilli: 1000 }] })).rejects.toThrow();
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 10000 }]);
    expect(await store.status()).toEqual({ pending: 0, failed: 0 });
  });

  it('refuses a zero, negative or fractional payment and changes nothing', async () => {
    for (const amount of [0, -5, 10.5]) {
      await expect(store.savePaymentIn({ id: 'p', partyId: PARTY, amount, docDate: '2026-12-14' })).rejects.toThrow();
    }
    expect(await store.status()).toEqual({ pending: 0, failed: 0 });
  });

  it('lists items with stock for the counter', async () => {
    expect(await store.listItems()).toEqual([
      { id: ITEM, name: 'Clutch plate', code: '22201', price: 35000, cost: 20000, stockMilli: 10000 },
    ]);
  });
});

/** Pretends the server refused the oldest pending change. */
async function reject(code: string, fields?: Record<string, string[]>) {
  const [entry] = await store.pending(1);
  await store.settle([entry!], [{ id: entry!.change.data.id, table: entry!.change.table, status: 'rejected', code, fields } as PushResult]);
  return entry!.seq;
}

describe('rejected changes', () => {
  it('lists what the server refused, with its reason, and counts it as failed', async () => {
    await store.saveSale(sale('doc-1', 1));
    const seq = await reject('totals_mismatch');
    const [r] = await store.listRejected();
    expect(r).toMatchObject({ seq, code: 'totals_mismatch', change: { table: 'sale', data: { id: 'doc-1' } } });
    expect(await store.status()).toEqual({ pending: 0, failed: 1 });
  });

  it('discarding a sale gives back the stock and the customer\'s due, and keeps the memo as rejected', async () => {
    await store.saveSale(sale('doc-1', 1)); // stock 10 -> 7.5, Rahim owes 57500
    const seq = await reject('overpaid');
    await store.discardRejected(seq);

    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 10000 }]);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: 0 }]);
    expect(await db.all(`SELECT status FROM documents`)).toEqual([{ status: 'rejected' }]); // kept, never erased
    expect(await store.status()).toEqual({ pending: 0, failed: 0 });
    expect(await store.listRejected()).toEqual([]);
    expect(await store.itemHistory(ITEM)).toEqual([]);
    expect((await store.dailyReport('2026-12-13')).sales.count).toBe(0);
  });

  it('discarding a purchase, payments and a count takes each one back', async () => {
    await store.savePurchase({
      table: 'purchase',
      data: { id: 'buy-1', series: 'P', number: 1, party_id: PARTY, doc_date: '2026-12-14', paid: 0, total: 40000, lines: [{ id: 'bl', item_id: ITEM, qty_milli: 2000, rate: 20000 }] },
    });
    await store.savePaymentOut({ id: 'out-1', partyId: PARTY, amount: 10000, docDate: '2026-12-14' });
    await store.savePaymentIn({ id: 'in-1', partyId: PARTY, amount: 5000, docDate: '2026-12-14' });
    await store.saveStockAdjustment({ id: 'adj-1', docDate: '2026-12-14', lines: [{ id: 'al', itemId: ITEM, deltaMilli: -3000 }] });
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 9000 }]);

    for (let i = 0; i < 4; i++) await store.discardRejected(await reject('overpaid'));

    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 10000 }]);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: 0 }]);
    expect(await db.all(`SELECT DISTINCT status FROM documents`)).toEqual([{ status: 'rejected' }]);
  });

  it('a pull does not lose what is still waiting: balances and stock stay server figure plus outstanding', async () => {
    await store.saveSale(sale('doc-1', 1)); // local: stock 7.5, Rahim owes 57500
    // the server replies with its own figures, which know nothing of doc-1 (not sent yet)
    await store.applyPull({
      parties: [{ id: PARTY, name: 'Rahim', phone_e164: null, kind: 'customer', balance: 1000, version: 5, deleted_at: null }],
      item_stock: [{ item_id: ITEM, qty_milli: 10000, version: 5 }],
    }, 5);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: 58500 }]); // server 1000 + this sale's 57500
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 7500 }]);

    // and a refused change keeps counting until the owner discards it, after which only the server figure is left
    const seq = await reject('overpaid');
    await store.applyPull({
      parties: [{ id: PARTY, name: 'Rahim', phone_e164: null, kind: 'customer', balance: 1000, version: 6, deleted_at: null }],
    }, 6);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: 58500 }]);
    await store.discardRejected(seq);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: 1000 }]);
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 10000 }]);
  });

  it('discarding an item or customer edit just removes it from the list', async () => {
    await store.saveItem({ id: ITEM, name: 'Renamed', cost: 1, price: 1 });
    await store.discardRejected(await reject('invalid', { name: ['bad'] }));
    expect(await store.status()).toEqual({ pending: 0, failed: 0 });
  });

  it('fixes a duplicate memo number by taking the next one and sending it again', async () => {
    await store.saveSale(sale('doc-1', 1));
    const seq = await reject('duplicate_number');
    await store.applyPull({ documents: [{ id: 'other-phone', type: 'sale', series: 'A', number: 4, party_id: null, doc_date: '2026-12-13', subtotal: 1, discount: 0, total: 1, paid: 1, status: 'posted', revision: 1, version: 9 }] }, 9);

    expect(await store.retryWithNewNumber(seq)).toBe(5); // the other phone used up to 4
    expect(await db.all(`SELECT number FROM documents WHERE id = 'doc-1'`)).toEqual([{ number: 5 }]);
    expect(await store.status()).toEqual({ pending: 1, failed: 0 });
    expect((await store.pending(1))[0]!.change).toMatchObject({ data: { id: 'doc-1', number: 5 } });
  });

  it('only renumbers duplicate numbers, and only waiting changes can be discarded', async () => {
    await store.saveSale(sale('doc-1', 1));
    await expect(store.discardRejected(1)).rejects.toThrow(); // still pending, not rejected
    const seq = await reject('overpaid');
    await expect(store.retryWithNewNumber(seq)).rejects.toThrow();
    await store.discardRejected(seq);
    await expect(store.discardRejected(seq)).rejects.toThrow(); // already settled
  });
});

describe('reversing a memo', () => {
  it('cancels a sale: stock and the due come back, the memo stays, and a reversal is queued', async () => {
    await store.saveSale(sale('doc-1', 1)); // stock 10 -> 7.5, Rahim owes 57500
    const number = await store.reverseDocument({ id: 'rev-1', targetId: 'doc-1', docDate: '2026-12-18' });

    expect(number).toBe(1);
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 10000 }]);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: 0 }]);
    expect(await db.all(`SELECT id, status FROM documents ORDER BY id`)).toEqual([
      { id: 'doc-1', status: 'reversed' }, { id: 'rev-1', status: 'posted' },
    ]);
    expect((await store.pending(10)).at(-1)!.change).toEqual({
      table: 'reverse',
      data: { id: 'rev-1', series: 'X', number: 1, doc_date: '2026-12-18', target_id: 'doc-1' },
    });
    expect(await store.itemHistory(ITEM)).toEqual([]);
    expect((await store.dailyReport('2026-12-13')).sales.count).toBe(0);
    expect(await store.nextNumber('X')).toBe(2);
  });

  it('cancels every kind of memo and lands back on the starting figures', async () => {
    const start = { stock: await db.all(`SELECT qty_milli FROM item_stock`), balance: await db.all(`SELECT balance FROM parties`) };
    await store.saveSale(sale('s1', 1));
    await store.savePaymentIn({ id: 'in1', partyId: PARTY, amount: 10000, docDate: '2026-12-13' });
    await store.savePurchase({
      table: 'purchase',
      data: { id: 'p1', series: 'P', number: 1, party_id: PARTY, doc_date: '2026-12-13', paid: 0, total: 40000, lines: [{ id: 'pl', item_id: ITEM, qty_milli: 2000, rate: 20000 }] },
    });
    await store.savePaymentOut({ id: 'out1', partyId: PARTY, amount: 5000, docDate: '2026-12-13' });
    await store.saveStockAdjustment({ id: 'a1', docDate: '2026-12-13', lines: [{ id: 'al', itemId: ITEM, deltaMilli: -1000 }] });

    for (const id of ['a1', 'out1', 'p1', 'in1', 's1']) await store.reverseDocument({ id: `rev-${id}`, targetId: id, docDate: '2026-12-18' });
    expect({ stock: await db.all(`SELECT qty_milli FROM item_stock`), balance: await db.all(`SELECT balance FROM parties`) }).toEqual(start);
  });

  it('refuses a second cancel, a cancel of a cancel, and unknown memos', async () => {
    await store.saveSale(sale('doc-1', 1));
    await store.reverseDocument({ id: 'rev-1', targetId: 'doc-1', docDate: '2026-12-18' });
    await expect(store.reverseDocument({ id: 'rev-2', targetId: 'doc-1', docDate: '2026-12-18' })).rejects.toThrow('already cancelled');
    await expect(store.reverseDocument({ id: 'rev-3', targetId: 'rev-1', docDate: '2026-12-18' })).rejects.toThrow('cannot be cancelled');
    await expect(store.reverseDocument({ id: 'rev-4', targetId: 'nope', docDate: '2026-12-18' })).rejects.toThrow('Unknown');
    expect(await store.status()).toEqual({ pending: 2, failed: 0 }); // the sale and its one reversal only
  });

  it('keeps counting a cancel that is still waiting when a pull replaces the figures', async () => {
    await store.saveSale(sale('doc-1', 1));
    await store.settle(await store.pending(1), [{ id: 'doc-1', table: 'sale', status: 'applied' } as PushResult]); // sale reached the server
    await store.reverseDocument({ id: 'rev-1', targetId: 'doc-1', docDate: '2026-12-18' }); // cancel not sent yet

    // the server's figures still include the sale (owes 57500, stock 7500)
    await store.applyPull({
      parties: [{ id: PARTY, name: 'Rahim', phone_e164: null, kind: 'customer', balance: 57500, version: 5, deleted_at: null }],
      item_stock: [{ item_id: ITEM, qty_milli: 7500, version: 5 }],
    }, 5);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: 0 }]);
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 10000 }]);
  });

  it('discarding a refused cancel puts the original memo and its figures back', async () => {
    await store.saveSale(sale('doc-1', 1));
    await store.settle(await store.pending(1), [{ id: 'doc-1', table: 'sale', status: 'applied' } as PushResult]);
    await store.reverseDocument({ id: 'rev-1', targetId: 'doc-1', docDate: '2026-12-18' });
    await store.discardRejected(await reject('forbidden'));

    expect(await db.all(`SELECT id, status FROM documents ORDER BY id`)).toEqual([
      { id: 'doc-1', status: 'posted' }, { id: 'rev-1', status: 'rejected' },
    ]);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: 57500 }]);
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 7500 }]);
  });

  it('when another phone already cancelled it, discarding our refused cancel leaves the memo cancelled', async () => {
    await store.saveSale(sale('doc-1', 1));
    await store.settle(await store.pending(1), [{ id: 'doc-1', table: 'sale', status: 'applied' } as PushResult]);
    await store.reverseDocument({ id: 'rev-1', targetId: 'doc-1', docDate: '2026-12-18' });
    // the server had already applied the other phone's cancel: its figures are back to zero and the memo is reversed
    await store.applyPull({
      parties: [{ id: PARTY, name: 'Rahim', phone_e164: null, kind: 'customer', balance: 0, version: 7, deleted_at: null }],
      item_stock: [{ item_id: ITEM, qty_milli: 10000, version: 7 }],
      documents: [{ id: 'doc-1', type: 'sale', series: 'A', number: 1, party_id: PARTY, doc_date: '2026-12-13', subtotal: 87500, discount: 0, total: 87500, paid: 30000, status: 'reversed', revision: 2, version: 7 }],
    }, 7);
    await store.discardRejected(await reject('already_reversed'));

    expect(await db.all(`SELECT status FROM documents WHERE id = 'doc-1'`)).toEqual([{ status: 'reversed' }]);
    expect(await db.all(`SELECT balance FROM parties`)).toEqual([{ balance: 0 }]);
    expect(await db.all(`SELECT qty_milli FROM item_stock`)).toEqual([{ qty_milli: 10000 }]);
  });

  it('lists a day\'s memos with cancelled ones marked, and their lines', async () => {
    await store.saveSale(sale('doc-1', 1));
    await store.saveSale(sale('doc-2', 2));
    await store.reverseDocument({ id: 'rev-1', targetId: 'doc-1', docDate: '2026-12-13' });

    const memos = await store.listMemos('2026-12-13');
    expect(memos.map((m) => [m.series, m.number, m.status, m.party])).toEqual([['A', 2, 'posted', 'Rahim'], ['A', 1, 'reversed', 'Rahim']]);
    expect(await store.memoLines('doc-2')).toEqual([{ itemId: ITEM, name: 'Clutch plate', qtyMilli: 2500, rate: 35000, discount: 0, amount: 87500 }]);
    expect(memos[0]).toMatchObject({ discount: 0, total: 87500, paid: 30000 });
  });
});

describe('item edit, hide and history', () => {
  it('edits an item in place and queues the change', async () => {
    await store.saveItem({ id: ITEM, name: 'Clutch plate (new)', code: '22201', cost: 21000, price: 38000 });
    expect(await store.listItems()).toEqual([
      { id: ITEM, name: 'Clutch plate (new)', code: '22201', price: 38000, cost: 21000, stockMilli: 10000 },
    ]);
    expect(await store.itemCount()).toBe(1); // edited, not duplicated
  });

  it('keeps an item\'s unit when it is edited without naming one', async () => {
    await store.saveItem({ id: ITEM, name: 'Clutch plate', unit: 'set', cost: 20000, price: 35000 });
    await store.saveItem({ id: ITEM, name: 'Clutch plate X', cost: 20000, price: 35000 });
    expect(await db.all(`SELECT unit, name FROM items`)).toEqual([{ unit: 'set', name: 'Clutch plate X' }]);
    expect((await store.pending(10)).at(-1)!.change).toMatchObject({ data: { unit: 'set' } });
  });

  it('hides and restores an item without erasing it, and queues each change', async () => {
    await store.setItemHidden(ITEM, true);
    expect(await store.listItems()).toEqual([]);
    expect((await store.listHiddenItems()).map((i) => i.id)).toEqual([ITEM]);
    expect(await db.all(`SELECT COUNT(*) AS n FROM items`)).toEqual([{ n: 1 }]); // still there

    await store.setItemHidden(ITEM, false);
    expect((await store.listItems()).map((i) => i.id)).toEqual([ITEM]);

    const [hide, show] = await store.pending(10);
    expect(hide!.change).toMatchObject({ table: 'items', data: { id: ITEM, name: 'Clutch plate', deleted: true } });
    expect(show!.change).toMatchObject({ data: { deleted: false } });
    await expect(store.setItemHidden('nope', true)).rejects.toThrow();
  });

  it('keeps a hidden item readable in old memos', async () => {
    await store.saveSale(sale('doc-1', 1));
    await store.setItemHidden(ITEM, true);
    expect(await store.itemHistory(ITEM)).toHaveLength(1);
  });

  it('lists every sale, purchase and count for an item, newest first, with the effect on stock', async () => {
    await store.saveSale(sale('doc-1', 1, { doc_date: '2026-12-10' })); // 2.5 sold to Rahim
    await store.savePurchase({
      table: 'purchase',
      data: { id: 'buy-1', series: 'P', number: 1, party_id: PARTY, doc_date: '2026-12-12', paid: 0, total: 100000, lines: [{ id: 'bl', item_id: ITEM, qty_milli: 5000, rate: 20000 }] },
    });
    await store.saveStockAdjustment({ id: 'adj-1', docDate: '2026-12-14', lines: [{ id: 'al', itemId: ITEM, deltaMilli: -1000 }] });

    const history = await store.itemHistory(ITEM);
    expect(history.map((h) => [h.type, h.docDate, h.stockDeltaMilli])).toEqual([
      ['stock_adjustment', '2026-12-14', -1000],
      ['purchase', '2026-12-12', 5000],
      ['sale', '2026-12-10', -2500],
    ]);
    expect(history[2]).toMatchObject({ party: 'Rahim', rate: 35000, amount: 87500, series: 'A', number: 1 });
    expect(await store.itemHistory(ITEM, 2)).toHaveLength(2);
    expect(await store.itemHistory('nope')).toEqual([]);
  });
});

describe('party statement', () => {
  // ids sort in the order the memos were made, as real UUIDv7 ids do
  async function history() {
    await store.saveSale(sale('s01', 1, { doc_date: '2026-12-13' })); // +87500 sold, 30000 paid: owes 57500
    await store.savePaymentIn({ id: 's02', partyId: PARTY, amount: 20000, docDate: '2026-12-14' }); // owes 37500
    await store.saveSale(sale('s03', 2, { doc_date: '2026-12-14', paid: 0 })); // owes 125000 ...
    await store.reverseDocument({ id: 's04', targetId: 's03', docDate: '2026-12-14' }); // ... until cancelled
    await store.savePurchase({ // bought back from them: 40000, 10000 paid, so 30000 comes off what they owe
      table: 'purchase',
      data: { id: 's05', series: 'P', number: 1, party_id: PARTY, doc_date: '2026-12-15', paid: 10000, total: 40000, lines: [{ id: 'bl', item_id: ITEM, qty_milli: 2000, rate: 20000 }] },
    });
    await store.savePaymentOut({ id: 's06', partyId: PARTY, amount: 5000, docDate: '2026-12-16' }); // owes 12500
  }

  it('lists every memo with a running balance that ends at the party balance', async () => {
    await history();
    const s = await store.partyStatement(PARTY);
    expect(s.opening).toBe(0);
    expect(s.rows.map((r) => [r.type, r.debit, r.credit, r.balance, r.cancelled])).toEqual([
      ['sale', 87500, 30000, 57500, false],
      ['payment_in', 0, 20000, 37500, false],
      ['sale', 0, 0, 37500, true],
      ['purchase', 10000, 40000, 7500, false],
      ['payment_out', 5000, 0, 12500, false],
    ]);
    expect(s.totals).toEqual({ debit: 102500, credit: 90000 });
    expect(s.closing).toBe(12500);
    expect((await store.listParties()).find((p) => p.id === PARTY)!.balance).toBe(s.closing);
  });

  it('for a date range, carries earlier memos into the opening balance', async () => {
    await history();
    const s = await store.partyStatement(PARTY, { from: '2026-12-14', to: '2026-12-15' });
    expect(s.opening).toBe(57500);
    expect(s.rows.map((r) => r.docDate)).toEqual(['2026-12-14', '2026-12-14', '2026-12-15']);
    expect(s.closing).toBe(7500);
    expect(s.opening + s.totals.debit - s.totals.credit).toBe(s.closing);
  });

  it('is empty for a party with no memos', async () => {
    expect(await store.partyStatement(PARTY)).toMatchObject({ opening: 0, rows: [], closing: 0 });
  });
});

describe('money accounts, expenses and the cash book', () => {
  async function day() {
    await store.saveMoneyAdjust({ id: 'm01', amount: 500000, docDate: '2026-12-13', account: 'cash', note: 'Opening cash' });
    await store.saveSale(sale('m02', 1, { doc_date: '2026-12-14' })); // 30000 paid in cash
    await store.savePaymentIn({ id: 'm03', partyId: PARTY, amount: 20000, docDate: '2026-12-14', account: 'bkash' });
    await store.saveExpense({ id: 'm04', amount: 5000, docDate: '2026-12-14', account: 'cash', category: 'snacks' });
    await store.saveTransfer({ id: 'm05', amount: 100000, docDate: '2026-12-14', from: 'cash', to: 'bank' });
    await store.saveExpense({ id: 'm06', amount: 9999, docDate: '2026-12-14', account: 'cash', category: 'rent' });
    await store.reverseDocument({ id: 'm07', targetId: 'm06', docDate: '2026-12-14' }); // a mistake, cancelled
  }

  it('keeps a balance for each account', async () => {
    await day();
    expect(await store.moneyBalances()).toEqual({ cash: 500000 + 30000 - 5000 - 100000, bank: 100000, bkash: 20000, nagad: 0 });
  });

  it('shows a day with each account opening, in, out and closing, and every movement', async () => {
    await day();
    const book = await store.cashBook('2026-12-14');
    expect(book.accounts.cash).toEqual({ opening: 500000, in: 30000, out: 105000, closing: 425000 });
    expect(book.accounts.bank).toEqual({ opening: 0, in: 100000, out: 0, closing: 100000 });
    expect(book.accounts.bkash).toEqual({ opening: 0, in: 20000, out: 0, closing: 20000 });
    expect(book.movements.map((m) => [m.type, m.account, m.amount])).toEqual([
      ['sale', 'cash', 30000],
      ['payment_in', 'bkash', 20000],
      ['expense', 'cash', -5000],
      ['transfer', 'cash', -100000],
      ['transfer', 'bank', 100000],
    ]);
    expect(book.movements.find((m) => m.type === 'payment_in')!.party).toBe('Rahim');
  });

  it('counts expenses in the daily report and only the cash account in its cash figures', async () => {
    await day();
    const r = await store.dailyReport('2026-12-14');
    expect(r.expenses).toEqual({ count: 1, total: 5000, byCategory: { snacks: 5000 } });
    expect(r.netProfit).toBe(r.profit - 5000);
    expect(r.cash).toEqual({ in: 30000, out: 105000, net: -75000 });
  });

  it('queues each money memo in the shape the server takes', async () => {
    await day();
    const changes = (await store.pending(50)).map((e) => e.change);
    expect(changes.find((c) => c.data.id === 'm01')).toEqual({
      table: 'money_adjust', data: { id: 'm01', series: 'K', number: 1, doc_date: '2026-12-13', total: 500000, account: 'cash', note: 'Opening cash' },
    });
    expect(changes.find((c) => c.data.id === 'm03')!.data.account).toBe('bkash');
    expect(changes.find((c) => c.data.id === 'm04')).toMatchObject({ table: 'expense', data: { series: 'E', category: 'snacks', account: 'cash' } });
    expect(changes.find((c) => c.data.id === 'm05')).toMatchObject({ table: 'transfer', data: { series: 'T', account: 'cash', to_account: 'bank' } });
  });

  it('refuses money memos that make no sense', async () => {
    await expect(store.saveTransfer({ id: 'x1', amount: 100, docDate: '2026-12-14', from: 'cash', to: 'cash' })).rejects.toThrow();
    await expect(store.saveExpense({ id: 'x2', amount: 0, docDate: '2026-12-14', account: 'cash', category: 'rent' })).rejects.toThrow();
    await expect(store.saveMoneyAdjust({ id: 'x3', amount: 0, docDate: '2026-12-14', account: 'cash' })).rejects.toThrow();
    await expect(store.savePaymentIn({ id: 'x4', partyId: PARTY, amount: 100, docDate: '2026-12-14', account: 'wallet' as never })).rejects.toThrow();
  });

  it('upgrades a database made before money accounts, keeping its memos as cash', async () => {
    const old = openNodeSqlite();
    await old.exec(`CREATE TABLE documents (
      id TEXT PRIMARY KEY, type TEXT NOT NULL, series TEXT NOT NULL, number INTEGER NOT NULL,
      party_id TEXT, doc_date TEXT NOT NULL, subtotal INTEGER NOT NULL DEFAULT 0, discount INTEGER NOT NULL DEFAULT 0,
      total INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'posted',
      revision INTEGER NOT NULL DEFAULT 1, version INTEGER NOT NULL DEFAULT 0)`);
    await old.run(`INSERT INTO documents (id, type, series, number, doc_date, total, paid) VALUES ('old', 'sale', 'A', 1, '2026-12-01', 1000, 1000)`);
    const upgraded = new SqlStore(old);
    await upgraded.init();
    await upgraded.init(); // running again changes nothing
    expect((await upgraded.moneyBalances()).cash).toBe(1000);
    await upgraded.saveExpense({ id: 'new', amount: 400, docDate: '2026-12-02', account: 'cash', category: 'other' });
    expect((await upgraded.moneyBalances()).cash).toBe(600);
  });
});

describe('matching payments to bills', () => {
  let n = 0;
  const id = () => `a-${String(++n).padStart(4, '0')}`;
  beforeEach(async () => {
    // two credit sales to Rahim: 57500 owed on 13 Dec, then 87500 owed on 14 Dec
    await store.saveSale(sale('bill-1', 1, { doc_date: '2026-12-13' }));
    await store.saveSale(sale('bill-2', 2, { doc_date: '2026-12-14', paid: 0 }));
  });

  it('lists what is still owed on each bill, oldest first', async () => {
    expect((await store.openBills(PARTY, 'sale')).map((b) => [b.id, b.open])).toEqual([['bill-1', 57500], ['bill-2', 87500]]);
  });

  it('settles the oldest bill first when nothing is chosen', async () => {
    await store.savePaymentIn({ id: 'pay-1', partyId: PARTY, amount: 60000, docDate: '2026-12-15', newId: id });
    expect((await store.openBills(PARTY, 'sale')).map((b) => [b.id, b.open])).toEqual([['bill-2', 85000]]);
  });

  it('settles the chosen bill first', async () => {
    await store.savePaymentIn({
      id: 'pay-1', partyId: PARTY, amount: 60000, docDate: '2026-12-15', newId: id,
      allocations: [{ billId: 'bill-2', amount: 87500 }],
    });
    expect((await store.openBills(PARTY, 'sale')).map((b) => [b.id, b.open])).toEqual([['bill-1', 57500], ['bill-2', 27500]]);
  });

  it('opens the bill again when the payment is cancelled', async () => {
    await store.savePaymentIn({ id: 'pay-1', partyId: PARTY, amount: 57500, docDate: '2026-12-15', newId: id });
    expect((await store.openBills(PARTY, 'sale')).map((b) => b.id)).toEqual(['bill-2']);
    await store.reverseDocument({ id: 'rev-1', targetId: 'pay-1', docDate: '2026-12-15' });
    expect((await store.openBills(PARTY, 'sale')).map((b) => [b.id, b.open])).toEqual([['bill-1', 57500], ['bill-2', 87500]]);
  });

  it("takes the server's matches over its own when they differ", async () => {
    await store.savePaymentIn({
      id: 'pay-1', partyId: PARTY, amount: 20000, docDate: '2026-12-15', newId: id, allocations: [{ billId: 'bill-2', amount: 20000 }],
    });
    // another phone had already paid bill-2 in full, so the server matched this payment to bill-1
    await store.applyPull({ payment_allocations: [{ id: 'srv-1', payment_id: 'pay-1', bill_id: 'bill-1', amount: 20000, version: 9 }] }, 9);
    expect(await db.all(`SELECT id, bill_id, amount FROM payment_allocations WHERE payment_id = 'pay-1'`))
      .toEqual([{ id: 'srv-1', bill_id: 'bill-1', amount: 20000 }]);
  });
});

describe('daily report', () => {
  it('adds up a day: sales, profit, cash, dues and top items', async () => {
    // day 1: sells 2.5 clutch plates for 87500 (cost 20000 each = 50000), 30000 paid, 57500 due
    await store.saveSale(sale('doc-1', 1, { doc_date: '2026-12-14' }));
    // a second sale the same day: 1 plate for 35000 minus 5000 discount, paid in full
    await store.saveSale(sale('doc-2', 2, {
      doc_date: '2026-12-14', discount: 5000, paid: 30000, total: 30000, party_id: null,
      lines: [{ id: 'doc-2-l1', item_id: ITEM, qty_milli: 1000, rate: 35000, discount: 0 }],
    }));
    await store.savePaymentIn({ id: 'pay-1', partyId: PARTY, amount: 20000, docDate: '2026-12-14' });
    await store.savePurchase({
      table: 'purchase',
      data: { id: 'buy-1', series: 'P', number: 1, party_id: PARTY, doc_date: '2026-12-14', paid: 60000, total: 100000, lines: [{ id: 'bl', item_id: ITEM, qty_milli: 5000, rate: 20000 }] },
    });
    await store.savePaymentOut({ id: 'out-1', partyId: PARTY, amount: 10000, docDate: '2026-12-14' });
    // a count that day found 1 plate missing (cost 20000), which is not a sale and must not touch profit or cash
    await store.saveStockAdjustment({ id: 'adj-1', docDate: '2026-12-14', lines: [{ id: 'adj-l', itemId: ITEM, deltaMilli: -1000 }] });
    // another day, must not leak in
    await store.saveSale(sale('doc-3', 3, { doc_date: '2026-12-15' }));

    const r = await store.dailyReport('2026-12-14');
    expect(r.stockAdjustment).toBe(-20000);
    expect(r.sales).toEqual({ count: 2, total: 117500, discount: 5000, paid: 60000, due: 57500 });
    expect(r.costOfGoods).toBe(50000 + 20000);
    expect(r.profit).toBe(117500 - 70000);
    expect(r.collected).toEqual({ count: 1, total: 20000 });
    expect(r.purchases).toEqual({ count: 1, total: 100000, paid: 60000, due: 40000 });
    expect(r.paidToSuppliers).toEqual({ count: 1, total: 10000 });
    expect(r.cash).toEqual({ in: 80000, out: 70000, net: 10000 });
    expect(r.topItems).toEqual([{ itemId: ITEM, name: 'Clutch plate', qtyMilli: 3500, amount: 122500 }]);
  });

  it('reports an empty day as zeros', async () => {
    const r = await store.dailyReport('2026-01-01');
    expect(r.sales.count).toBe(0);
    expect(r.profit).toBe(0);
    expect(r.cash).toEqual({ in: 0, out: 0, net: 0 });
    expect(r.topItems).toEqual([]);
  });

  it('totals what customers owe and what the shop owes right now', async () => {
    await store.saveSale(sale('doc-1', 1)); // Rahim owes 57500
    const supplier = '01930000-0000-7000-8000-0000000000f1';
    await store.saveParty({ id: supplier, name: 'Karim Traders', kind: 'supplier' });
    await store.savePurchase({
      table: 'purchase',
      data: { id: 'buy-1', series: 'P', number: 1, party_id: supplier, doc_date: '2026-12-14', paid: 0, total: 40000, lines: [{ id: 'bl', item_id: ITEM, qty_milli: 2000, rate: 20000 }] },
    });
    expect(await store.outstanding()).toEqual({ receivable: 57500, payable: 40000 });
  });
});

describe('sync engine', () => {
  it('pushes the outbox in order, clears what was applied, then pulls', async () => {
    await store.saveSale(sale('doc-1', 1));
    await store.saveSale(sale('doc-2', 2));
    const api = fakeApi({
      pull: vi.fn(async () => ({
        cursor: 9, has_more: false,
        changes: { documents: [{ id: 'doc-1', type: 'sale', series: 'A', number: 1, party_id: PARTY, doc_date: '2026-12-13T00:00:00.000000Z', subtotal: 87500, discount: 0, total: 87500, paid: 30000, status: 'posted', revision: 1, version: 8 }] },
      })),
    });

    const result = await createSyncEngine({ store, api }).sync();

    expect(result).toEqual({ pushed: 2, rejected: 0, pulledRows: 1 });
    expect(api.push.mock.calls[0]![0].map((c: Change) => c.data.id)).toEqual(['doc-1', 'doc-2']);
    expect(await store.status()).toEqual({ pending: 0, failed: 0 });
    expect(await store.getCursor()).toBe(9);
    expect(await db.all(`SELECT version, doc_date FROM documents WHERE id = 'doc-1'`)).toEqual([{ version: 8, doc_date: '2026-12-13' }]);
  });

  it('keeps rejected changes for the owner instead of dropping them', async () => {
    await store.saveSale(sale('doc-1', 1));
    const api = fakeApi({
      push: vi.fn(async (changes: Change[]) => changes.map((c) => ({ id: c.data.id, table: c.table, status: 'rejected' as const, code: 'totals_mismatch' }))),
    });

    const result = await createSyncEngine({ store, api }).sync();

    expect(result.rejected).toBe(1);
    expect(await store.status()).toEqual({ pending: 0, failed: 1 });
    expect(await db.all(`SELECT error_code FROM outbox`)).toEqual([{ error_code: 'totals_mismatch' }]);
  });

  it('keeps everything and does not move the cursor when the network fails', async () => {
    await store.saveSale(sale('doc-1', 1));
    const api = fakeApi({ push: vi.fn(async () => { throw new Error('offline'); }) });

    await expect(createSyncEngine({ store, api }).sync()).rejects.toThrow('offline');

    expect(await store.status()).toEqual({ pending: 1, failed: 0 });
    expect(await db.all(`SELECT attempts FROM outbox`)).toEqual([{ attempts: 1 }]);
    expect(await store.getCursor()).toBe(3);
    expect(api.pull).not.toHaveBeenCalled();
  });

  it('follows has_more until the server says it is caught up', async () => {
    const pages: PullResponse[] = [
      { cursor: 5, has_more: true, changes: {} },
      { cursor: 8, has_more: true, changes: {} },
      { cursor: 9, has_more: false, changes: {} },
    ];
    const api = fakeApi({ pull: vi.fn(async () => pages.shift()!) });

    await createSyncEngine({ store, api }).sync();

    expect(api.pull.mock.calls.map((c) => c[0])).toEqual([3, 5, 8]);
    expect(await store.getCursor()).toBe(9);
  });

  it('shares one run between callers that arrive together', async () => {
    await store.saveSale(sale('doc-1', 1));
    const api = fakeApi();
    const engine = createSyncEngine({ store, api });

    const [a, b] = await Promise.all([engine.sync(), engine.sync()]);

    expect(a).toBe(b);
    expect(api.push).toHaveBeenCalledTimes(1);
  });

  it('applying the same pull twice changes nothing, and removed items are hidden', async () => {
    const changes = { items: [{ id: ITEM, name: 'Clutch plate', code: '22201', unit: 'pc', cost: 20000, price: 35000, version: 9, deleted_at: '2026-12-13T09:00:00Z' }] };
    await store.applyPull(changes, 10);
    await store.applyPull(changes, 10);

    expect(await db.all(`SELECT COUNT(*) AS n FROM items`)).toEqual([{ n: 1 }]);
    expect(await store.listItems()).toEqual([]);
  });

  it('backs off from 5 seconds up to 5 minutes', () => {
    expect([0, 1, 2, 3, 10].map(retryDelayMs)).toEqual([5_000, 10_000, 20_000, 40_000, 300_000]);
  });
});
