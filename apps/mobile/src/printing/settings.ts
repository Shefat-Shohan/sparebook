import * as SecureStore from 'expo-secure-store';
import type { PaperWidth } from '@sparebook/receipt';

export interface PrinterSettings {
  address: string;
  name: string;
  paper: PaperWidth;
}

const KEY = 'printer';

export async function loadPrinter(): Promise<PrinterSettings | null> {
  const raw = await SecureStore.getItemAsync(KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PrinterSettings;
    return parsed.address && (parsed.paper === 58 || parsed.paper === 80) ? parsed : null;
  } catch {
    return null;
  }
}

export async function savePrinter(settings: PrinterSettings): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(settings));
}
