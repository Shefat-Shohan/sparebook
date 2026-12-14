import { useRouter } from 'expo-router';
import { useCallback, type ReactElement } from 'react';
import { Alert } from 'react-native';
import { t } from '@sparebook/i18n';
import type { ReceiptData } from '@sparebook/receipt';
import { PermissionDenied, PrinterUnavailable } from './bluetooth';
import { loadPrinter } from './settings';
import { useReceiptOutput } from './useReceiptOutput';

/**
 * Print or share any receipt, with the same printer choice and Bangla error messages as the counter.
 * Put `host` in the screen's output.
 */
export function useReceiptActions(): {
  host: ReactElement | null;
  print: (data: ReceiptData) => Promise<void>;
  share: (data: ReceiptData) => Promise<void>;
} {
  const router = useRouter();
  const output = useReceiptOutput();

  const fail = useCallback((e: unknown) => {
    const key = e instanceof PermissionDenied ? 'errPrintPermission' : e instanceof PrinterUnavailable ? 'errPrintUnavailable' : 'errPrint';
    Alert.alert(t('printReceipt'), t(key));
  }, []);

  const print = useCallback(
    async (data: ReceiptData) => {
      const printer = await loadPrinter();
      if (!printer) return void router.push('/printer'); // first time: choose a printer, then tap print again
      try {
        await output.print(data, printer);
      } catch (e) {
        fail(e);
      }
    },
    [output, router, fail],
  );

  const share = useCallback(
    async (data: ReceiptData) => {
      try {
        await output.share(data);
      } catch (e) {
        fail(e);
      }
    },
    [output, fail],
  );

  return { host: output.host, print, share };
}
