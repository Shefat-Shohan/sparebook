import { buildSalePush, emptyCart, addItem } from '@sparebook/domain';
import { describe, expect, it } from 'vitest';
import { createSyncEngine } from './engine';
import { createHttpApi } from './http';
import { SqlStore, type SaleChange } from './store';
import { openNodeSqlite } from './testing/node-sqlite';

/**
 * Two phones against a real running API. Skipped unless SYNC_E2E_URL, SYNC_E2E_TOKEN and
 * SYNC_E2E_BUSINESS are set (see the steps in the project notes).
 */
const url = process.env.SYNC_E2E_URL;
const token = process.env.SYNC_E2E_TOKEN;
const businessId = process.env.SYNC_E2E_BUSINESS;

const uuid = (n: number) => `01930000-0000-7000-8000-${String(n).padStart(12, '0')}`;

async function phone() {
  const db = openNodeSqlite();
  const store = new SqlStore(db);
  await store.init();
  const engine = createSyncEngine({ store, api: createHttpApi({ baseUrl: url!, token: token!, businessId: businessId! }) });
  return { db, store, engine };
}

describe.skipIf(!url || !token || !businessId)('two phones syncing through the real API', () => {
  it('moves an item and a sale from phone A to phone B, with matching stock and no double counting', async () => {
    const a = await phone();
    const b = await phone();

    await a.store.saveItem({ id: uuid(1), name: 'Clutch plate', code: '22201', cost: 20000, price: 35000 });
    const sale = buildSalePush(addItem(emptyCart, { id: uuid(1), name: 'Clutch plate', rate: 35000 }, 2500), {
      id: uuid(100), series: 'A', number: await a.store.nextNumber('A'), docDate: '2026-12-13', newId: (() => { let n = 200; return () => uuid(n++); })(),
    });
    await a.store.saveSale(sale as SaleChange);

    expect(await a.engine.sync()).toMatchObject({ pushed: 2, rejected: 0 });
    expect(await a.store.status()).toEqual({ pending: 0, failed: 0 });

    // Phone A's optimistic stock was replaced by the server's value, not added to it.
    expect(await a.db.all(`SELECT qty_milli FROM item_stock WHERE item_id = ?`, [uuid(1)])).toEqual([{ qty_milli: -2500 }]);

    await b.engine.sync();
    expect(await b.store.listItems()).toEqual([
      { id: uuid(1), name: 'Clutch plate', code: '22201', price: 35000, cost: 20000, stockMilli: -2500 },
    ]);
    expect(await b.db.all(`SELECT total, paid FROM documents`)).toEqual([{ total: 87500, paid: 87500 }]);
    expect(await b.db.all(`SELECT COUNT(*) AS n FROM document_lines`)).toEqual([{ n: 1 }]);

    // Running it again changes nothing.
    expect(await a.engine.sync()).toMatchObject({ pushed: 0, rejected: 0 });
    expect(await b.engine.sync()).toMatchObject({ pushed: 0, pulledRows: 0 });
  });

  it('keeps a sale the server refuses, so the owner can see it', async () => {
    const a = await phone();
    await a.engine.sync();

    const bad = buildSalePush(addItem(emptyCart, { id: uuid(1), name: 'Clutch plate', rate: 35000 }), {
      id: uuid(101), series: 'A', number: 50, docDate: '2026-12-13', newId: () => uuid(300),
    });
    bad.data.total = 1; // wrong on purpose: the server recalculates every total
    await a.store.enqueue(bad);

    expect(await a.engine.sync()).toMatchObject({ pushed: 0, rejected: 1 });
    expect(await a.store.status()).toEqual({ pending: 0, failed: 1 });
    expect(await a.db.all(`SELECT error_code FROM outbox`)).toEqual([{ error_code: 'totals_mismatch' }]);
  });
});
