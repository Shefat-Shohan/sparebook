import { createHttpApi, createSyncEngine, SqlStore } from '@sparebook/sync-client';
import { DEMO_ITEMS } from './demoItems';
import type { SyncConfig } from './session/SessionProvider';
import { openPhoneDb } from './sqliteAdapter';

export interface Shop {
  store: SqlStore;
  engine: ReturnType<typeof createSyncEngine>;
}

/** One local database per shop, so two shops on one phone never mix. Every screen shares the same open connection. */
const shops = new Map<string, Promise<Shop>>();

export function openShop(config: SyncConfig): Promise<Shop> {
  let shop = shops.get(config.businessId);
  if (!shop) {
    shop = (async () => {
      const store = new SqlStore(await openPhoneDb(`sparebook-${config.businessId}.db`));
      await store.init();
      // Development only: lets a fresh shop be tried without typing items in first.
      if (__DEV__ && (await store.itemCount()) === 0) {
        for (const item of DEMO_ITEMS) await store.saveItem(item);
      }
      return { store, engine: createSyncEngine({ store, api: createHttpApi(config) }) };
    })();
    shops.set(config.businessId, shop);
  }
  return shop;
}
