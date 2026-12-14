import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { createHttpApi, createSyncEngine, SqlStore } from '@sparebook/sync-client';
import { indexedDbPersistence } from './db/indexedDb';
import { openSqlJsDb } from './db/sqlJsDb';
import type { SyncConfig } from './session';

export interface Shop {
  store: SqlStore;
  engine: ReturnType<typeof createSyncEngine>;
}

const sqlJs = initSqlJs({ locateFile: () => wasmUrl });

/** One browser database per shop. Every screen shares the same open connection. */
const shops = new Map<string, Promise<Shop>>();

export function openShop(config: SyncConfig): Promise<Shop> {
  let shop = shops.get(config.businessId);
  if (!shop) {
    shop = (async () => {
      const store = new SqlStore(await openSqlJsDb(await sqlJs, indexedDbPersistence(config.businessId)));
      await store.init();
      return { store, engine: createSyncEngine({ store, api: createHttpApi(config) }) };
    })();
    shops.set(config.businessId, shop);
  }
  return shop;
}

/** Forget the open connection, so signing in as another shop never reuses it. */
export const closeShops = () => shops.clear();
