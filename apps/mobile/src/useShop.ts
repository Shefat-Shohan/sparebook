import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, retryDelayMs, type SaleChange, type SyncStatus } from '@sparebook/sync-client';
import type { SyncConfig } from './session/SessionProvider';
import { openShop } from './shopDb';
import type { CounterItem } from './types';

const AUTO_SYNC_MS = 120_000;

type SyncState = 'idle' | 'syncing' | 'error';

/** The counter's data and sync, kept in one place so screens only see items, status and a few actions. */
export function useShop(config: SyncConfig, onTokenRejected: () => void) {
  const [items, setItems] = useState<CounterItem[]>([]);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<SyncStatus>({ pending: 0, failed: 0 });
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rejectedHandler = useRef(onTokenRejected);
  rejectedHandler.current = onTokenRejected;

  const refresh = useCallback(async () => {
    const { store } = await openShop(config);
    const rows = await store.listItems();
    setItems(rows.map((r) => ({ id: r.id, name: r.name, code: r.code, rate: r.price, stockMilli: r.stockMilli })));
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
        rejectedHandler.current(); // this device was logged out on the server
        return;
      }
      // Offline or server trouble: nothing is lost, try again later with a growing wait.
      setSyncState('error');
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
    return () => {
      alive = false;
      clearInterval(interval);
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

  return { items, ready, status, syncState, saveSale, syncNow, refresh };
}
