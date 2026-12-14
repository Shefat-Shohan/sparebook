import { createAuthApi } from '@sparebook/sync-client';

export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000';
export const DEVICE_NAME = 'Web browser';

export const authApi = createAuthApi(API_URL);

export interface Stored {
  token: string | null;
  businessId: string | null;
}

const TOKEN_KEY = 'sparebook.token';
const BUSINESS_KEY = 'sparebook.business';

/**
 * The login token is kept in this browser's localStorage, so a script injected into the page could read it
 * (a phone keeps it in secure storage instead). The page loads no third-party scripts, and a lost browser
 * can be signed out from the phone's "ফোন ও নিরাপত্তা" list.
 */
export const readStored = (): Stored => ({
  token: localStorage.getItem(TOKEN_KEY),
  businessId: localStorage.getItem(BUSINESS_KEY),
});

export function writeStored(next: Partial<Stored>): void {
  if (next.token !== undefined) next.token ? localStorage.setItem(TOKEN_KEY, next.token) : localStorage.removeItem(TOKEN_KEY);
  if (next.businessId !== undefined) next.businessId ? localStorage.setItem(BUSINESS_KEY, next.businessId) : localStorage.removeItem(BUSINESS_KEY);
}

export interface SyncConfig {
  baseUrl: string;
  token: string;
  businessId: string;
}
