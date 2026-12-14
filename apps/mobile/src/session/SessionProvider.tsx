import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createAuthApi, type ShopSummary } from '@sparebook/sync-client';
import { API_URL, DEVICE_NAME } from '../config';
import { clearStored, loadStored, storeBusiness, storeToken } from './storage';

type Status = 'loading' | 'signedOut' | 'needsShop' | 'ready';

export interface SyncConfig {
  baseUrl: string;
  token: string;
  businessId: string;
}

interface Session {
  status: Status;
  /** Present once signed in and a shop is chosen. */
  config: SyncConfig | null;
  shops: ShopSummary[];
  requestCode(phoneE164: string): Promise<void>;
  verifyCode(phoneE164: string, code: string): Promise<void>;
  chooseShop(businessId: string): Promise<void>;
  createShop(name: string): Promise<void>;
  signOut(): Promise<void>;
  /** The server no longer accepts this device's token (for example the owner logged it out). */
  tokenRejected(): Promise<void>;
}

const SessionContext = createContext<Session | null>(null);
const authApi = createAuthApi(API_URL);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside SessionProvider');
  return session;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [token, setToken] = useState<string | null>(null);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [shops, setShops] = useState<ShopSummary[]>([]);

  // Starting with a stored token and shop never needs the network, so the counter opens offline.
  useEffect(() => {
    void (async () => {
      const stored = await loadStored();
      if (stored.token && stored.businessId) {
        setToken(stored.token);
        setBusinessId(stored.businessId);
        setStatus('ready');
      } else if (stored.token) {
        setToken(stored.token);
        await afterSignIn(stored.token).catch(() => setStatus('signedOut'));
      } else {
        setStatus('signedOut');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function afterSignIn(deviceToken: string) {
    const me = await authApi.me(deviceToken);
    setShops(me.businesses);
    const only = me.businesses.length === 1 ? me.businesses[0] : undefined;
    if (only) {
      await storeBusiness(only.id);
      setBusinessId(only.id);
      setStatus('ready');
    } else {
      setStatus('needsShop');
    }
  }

  const requestCode = useCallback((phoneE164: string) => authApi.requestOtp(phoneE164), []);

  const verifyCode = useCallback(async (phoneE164: string, code: string) => {
    const deviceToken = await authApi.verifyOtp(phoneE164, code, DEVICE_NAME);
    await storeToken(deviceToken);
    setToken(deviceToken);
    await afterSignIn(deviceToken);
  }, []);

  const chooseShop = useCallback(async (id: string) => {
    await storeBusiness(id);
    setBusinessId(id);
    setStatus('ready');
  }, []);

  const createShop = useCallback(
    async (name: string) => {
      if (!token) return;
      const shop = await authApi.createBusiness(token, { name });
      await chooseShop(shop.id);
    },
    [token, chooseShop],
  );

  const reset = useCallback(async () => {
    await clearStored();
    setToken(null);
    setBusinessId(null);
    setShops([]);
    setStatus('signedOut');
  }, []);

  const signOut = useCallback(async () => {
    if (token) await authApi.logout(token).catch(() => undefined); // offline logout still clears this phone
    await reset();
  }, [token, reset]);

  const value = useMemo<Session>(
    () => ({
      status,
      config: status === 'ready' && token && businessId ? { baseUrl: API_URL, token, businessId } : null,
      shops,
      requestCode,
      verifyCode,
      chooseShop,
      createShop,
      signOut,
      tokenRejected: reset,
    }),
    [status, token, businessId, shops, requestCode, verifyCode, chooseShop, createShop, signOut, reset],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
