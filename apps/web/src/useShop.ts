import { useCallback, useEffect, useRef, useState } from 'react';
import type { SearchItem } from '@sparebook/search';
import { ApiError, retryDelayMs, type SaleChange, type SyncStatus } from '@sparebook/sync-client';
import type { SyncConfig } from './session';
import { openShop } from './shop';

const AUTO_SYNC_MS = 120_000;

export interface CounterItem extends SearchItem {
  rate: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
}

export type SyncState = 'idle' | 'syncing' | 'error';

/** The counter's data and sync in one place, the same shape as the phone's hook. */
export function useShop(config: SyncConfig, onTokenRejected: () => void) {
  const [items, setItems] = useState<CounterItem[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<SyncStatus>({ pending: 0, failed: 0 });
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rejected = useRef(onTokenRejected);
  rejected.current = onTokenRejected;

  const refresh = useCallback(async () => {
    const { store } = await openShop(config);
    const rows = await store.listItems();
    setItems(rows.map((r) => ({ id: r.id, name: r.name, code: r.code, rate: r.price, stockMilli: r.stockMilli })));
    setCustomers((await store.listParties()).filter((p) => p.kind === 'customer').map((p) => ({ id: p.id, name: p.name, phone: p.phone, balance: p.balance })));
    setStatus(await store.status());
  }, [config]);

  const syncNow = useCallback(async () => {
    const { engine } = await openShop(config);
    setSyncState('syncing');
    try {
      await engine.sync();
      failures.current = 0;
      setSyncState('idle');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        rejected.current(); // this browser was signed out on the server
        return;
      }
      setSyncState('error'); // offline or server trouble: nothing is lost, try again with a growing wait
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void syncNow(), retryDelayMs(failures.current++));
    }
    await refresh();
  }, [config, refresh]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      await refresh();
      if (!alive) return;
      setReady(true);
      void syncNow();
    })();
    const interval = setInterval(() => void syncNow(), AUTO_SYNC_MS);
    const online = () => void syncNow(); // the connection came back: send what is waiting
    window.addEventListener('online', online);
    return () => {
      alive = false;
      clearInterval(interval);
      window.removeEventListener('online', online);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [refresh, syncNow]);

  const saveSale = useCallback(
    async (build: (nextNumber: number) => SaleChange) => {
      const { store } = await openShop(config);
      const sale = build(await store.nextNumber('A'));
      await store.saveSale(sale);
      await refresh();
      void syncNow();
      return sale.data.number;
    },
    [config, refresh, syncNow],
  );

  const addCustomer = useCallback(
    async (customer: { id: string; name: string; phone: string | null }) => {
      const { store } = await openShop(config);
      await store.saveParty({ ...customer, kind: 'customer' });
      await refresh();
    },
    [config, refresh],
  );

  const addNewItem = useCallback(
    async (item: { id: string; name: string; code: string | null; price: number; cost: number }) => {
      const { store } = await openShop(config);
      await store.saveItem(item);
      await refresh();
      void syncNow();
    },
    [config, refresh, syncNow],
  );

  return { items, customers, ready, status, syncState, saveSale, addCustomer, addNewItem, syncNow, refresh };
}
