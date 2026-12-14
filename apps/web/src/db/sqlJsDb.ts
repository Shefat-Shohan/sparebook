import type { SqlJsStatic } from 'sql.js';
import type { SqlDb, SqlValue } from '@sparebook/sync-client';

/** Where the database file lives between visits. In the browser this is IndexedDB. */
export interface Persistence {
  load(): Promise<Uint8Array | null>;
  save(bytes: Uint8Array): Promise<void>;
}

/**
 * SQLite compiled to WebAssembly (sql.js) behind the same small interface the phone uses, so the browser
 * counter runs the very same store and sync code. The database lives in memory and its whole file is written
 * to `persistence` after every committed transaction, and the write is awaited: when a save returns, the memo
 * is on disk, so closing the tab right after cannot lose it.
 */
export async function openSqlJsDb(SQL: SqlJsStatic, persistence: Persistence): Promise<SqlDb> {
  const saved = await persistence.load();
  const db = new SQL.Database(saved ?? undefined);

  let depth = 0; // above zero while a transaction is open
  let queue: Promise<unknown> = Promise.resolve(); // transactions take turns on this one connection
  let writing: Promise<void> = Promise.resolve(); // file writes never overlap or arrive out of order

  const persist = () => {
    const bytes = db.export(); // a snapshot taken now, so a later change cannot sneak into an earlier write
    writing = writing.then(() => persistence.save(bytes));
    return writing;
  };

  return {
    async exec(sql) {
      db.exec(sql);
      if (depth === 0) await persist();
    },
    async run(sql, params: SqlValue[] = []) {
      db.run(sql, params);
      if (depth === 0) await persist();
    },
    async all<T>(sql: string, params: SqlValue[] = []) {
      const statement = db.prepare(sql);
      try {
        statement.bind(params);
        const rows: T[] = [];
        while (statement.step()) rows.push(statement.getAsObject() as T);
        return rows;
      } finally {
        statement.free();
      }
    },
    async transaction<T>(fn: () => Promise<T>) {
      const turn = queue;
      let finish!: () => void;
      queue = new Promise<void>((resolve) => (finish = resolve));
      await turn;
      try {
        db.run('BEGIN');
        depth++;
        let result: T;
        try {
          result = await fn();
          db.run('COMMIT');
        } catch (error) {
          db.run('ROLLBACK');
          throw error;
        } finally {
          depth--;
        }
        await persist();
        return result;
      } finally {
        finish();
      }
    },
  };
}
