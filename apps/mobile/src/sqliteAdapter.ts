import { openDatabaseAsync } from 'expo-sqlite';
import type { SqlDb, SqlValue } from '@sparebook/sync-client';

/** expo-sqlite behind the small interface the sync client uses. */
export async function openPhoneDb(name = 'sparebook.db'): Promise<SqlDb> {
  const db = await openDatabaseAsync(name);
  await db.execAsync('PRAGMA journal_mode = WAL;');

  return {
    exec: (sql) => db.execAsync(sql),
    async run(sql, params: SqlValue[] = []) {
      await db.runAsync(sql, params);
    },
    all: <T,>(sql: string, params: SqlValue[] = []) => db.getAllAsync<T>(sql, params),
    transaction: async <T,>(fn: () => Promise<T>) => {
      let result!: T;
      await db.withTransactionAsync(async () => {
        result = await fn();
      });
      return result;
    },
  };
}
