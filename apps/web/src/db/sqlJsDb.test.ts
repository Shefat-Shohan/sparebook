import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { SqlStore } from '@sparebook/sync-client';
import { openSqlJsDb, type Persistence } from './sqlJsDb';

let SQL: SqlJsStatic;
beforeAll(async () => {
  SQL = await initSqlJs();
});

/** An in-memory stand-in for IndexedDB that counts writes. */
function memoryDisk(): Persistence & { bytes: Uint8Array | null; writes: number } {
  const disk = {
    bytes: null as Uint8Array | null,
    writes: 0,
    async load() {
      return disk.bytes;
    },
    async save(bytes: Uint8Array) {
      disk.bytes = bytes;
      disk.writes++;
    },
  };
  return disk;
}

describe('sql.js database behind the sync interface', () => {
  it('reads and writes rows with parameters', async () => {
    const db = await openSqlJsDb(SQL, memoryDisk());
    await db.exec('CREATE TABLE t (id TEXT PRIMARY KEY, n INTEGER, note TEXT)');
    await db.run('INSERT INTO t VALUES (?, ?, ?)', ['a', 5, 'দোকান']);
    await db.run('INSERT INTO t VALUES (?, ?, ?)', ['b', 7, null]);
    expect(await db.all('SELECT * FROM t ORDER BY id')).toEqual([
      { id: 'a', n: 5, note: 'দোকান' }, { id: 'b', n: 7, note: null },
    ]);
    expect(await db.all('SELECT n FROM t WHERE id = ?', ['b'])).toEqual([{ n: 7 }]);
  });

  it('commits a transaction, rolls one back on error, and writes to disk once per commit', async () => {
    const disk = memoryDisk();
    const db = await openSqlJsDb(SQL, disk);
    await db.exec('CREATE TABLE t (n INTEGER)');
    const before = disk.writes;

    await db.transaction(async () => {
      await db.run('INSERT INTO t VALUES (1)');
      await db.run('INSERT INTO t VALUES (2)');
    });
    expect(disk.writes).toBe(before + 1); // not one write per statement

    await expect(
      db.transaction(async () => {
        await db.run('INSERT INTO t VALUES (3)');
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await db.all('SELECT n FROM t ORDER BY n')).toEqual([{ n: 1 }, { n: 2 }]);
    expect(disk.writes).toBe(before + 1); // a rolled-back change is never written
  });

  it('keeps data between visits: a new connection sees what the last one saved', async () => {
    const disk = memoryDisk();
    const first = await openSqlJsDb(SQL, disk);
    await first.exec('CREATE TABLE t (n INTEGER)');
    await first.transaction(async () => first.run('INSERT INTO t VALUES (42)'));

    const second = await openSqlJsDb(SQL, disk);
    expect(await second.all('SELECT n FROM t')).toEqual([{ n: 42 }]);
  });

  it('lets two transactions started together take turns instead of mixing', async () => {
    const db = await openSqlJsDb(SQL, memoryDisk());
    await db.exec('CREATE TABLE t (who TEXT, step INTEGER)');
    const slow = (who: string) =>
      db.transaction(async () => {
        await db.run('INSERT INTO t VALUES (?, 1)', [who]);
        await new Promise((r) => setTimeout(r, 5));
        await db.run('INSERT INTO t VALUES (?, 2)', [who]);
      });
    await Promise.all([slow('a'), slow('b')]);
    const rows = await db.all<{ who: string }>('SELECT who FROM t');
    expect(rows.map((r) => r.who)).toEqual(['a', 'a', 'b', 'b']);
  });

  it('runs the real store: a sale saved, closed, and reopened is still waiting to be sent', async () => {
    const disk = memoryDisk();
    const store = new SqlStore(await openSqlJsDb(SQL, disk));
    await store.init();
    await store.saveItem({ id: 'item-1', name: 'Clutch plate', price: 35000, cost: 20000 });
    await store.saveSale({
      table: 'sale',
      data: {
        id: 'sale-1', series: 'A', number: 1, party_id: null, doc_date: '2026-12-20', discount: 0, paid: 35000, total: 35000,
        lines: [{ id: 'line-1', item_id: 'item-1', qty_milli: 1000, rate: 35000, discount: 0 }],
      },
    });

    const reopened = new SqlStore(await openSqlJsDb(SQL, disk)); // as after closing the tab
    await reopened.init();
    expect((await reopened.pending(10)).map((e) => e.change.table)).toEqual(['items', 'sale']);
    expect(await reopened.nextNumber('A')).toBe(2);
    expect((await reopened.listItems())[0]!.stockMilli).toBe(-1000);
  });
});
