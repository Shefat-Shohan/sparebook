import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'deviceToken';
const BUSINESS_KEY = 'businessId';

export interface StoredSession {
  token: string | null;
  businessId: string | null;
}

/** The device token lives in the platform's secure storage, never in the app database or the bundle. */
export async function loadStored(): Promise<StoredSession> {
  const [token, businessId] = await Promise.all([SecureStore.getItemAsync(TOKEN_KEY), SecureStore.getItemAsync(BUSINESS_KEY)]);
  return { token, businessId };
}

export async function storeToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function storeBusiness(businessId: string): Promise<void> {
  await SecureStore.setItemAsync(BUSINESS_KEY, businessId);
}

export async function clearStored(): Promise<void> {
  await Promise.all([SecureStore.deleteItemAsync(TOKEN_KEY), SecureStore.deleteItemAsync(BUSINESS_KEY)]);
}
