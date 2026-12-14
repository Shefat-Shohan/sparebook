import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t, type MessageKey } from '@sparebook/i18n';
import type { PaperWidth } from '@sparebook/receipt';
import { listPairedPrinters, PermissionDenied, PrinterUnavailable, type PairedPrinter } from '../src/printing/bluetooth';
import { loadPrinter, savePrinter } from '../src/printing/settings';
import { colors, space } from '../src/theme';

/** Pick which paired Bluetooth printer receipts go to, and its paper width. */
export default function PrinterPicker() {
  const router = useRouter();
  const [printers, setPrinters] = useState<PairedPrinter[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [paper, setPaper] = useState<PaperWidth>(58);
  const [error, setError] = useState<MessageKey | null>(null);

  useEffect(() => {
    void (async () => {
      const current = await loadPrinter();
      if (current) {
        setSelected(current.address);
        setPaper(current.paper);
      }
      try {
        setPrinters(await listPairedPrinters());
      } catch (e) {
        setError(e instanceof PermissionDenied ? 'errPrintPermission' : e instanceof PrinterUnavailable ? 'errPrintUnavailable' : 'errPrint');
      }
    })();
  }, []);

  const choose = useCallback(
    async (printer: PairedPrinter) => {
      await savePrinter({ address: printer.address, name: printer.name, paper });
      router.back();
    },
    [paper, router],
  );

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('printerTitle')}</Text>
        <Text style={styles.hint}>{t('printerHint')}</Text>

        <View style={styles.papers}>
          {([58, 80] as const).map((w) => (
            <Pressable key={w} style={[styles.paper, paper === w && styles.paperOn]} onPress={() => setPaper(w)} accessibilityRole="button">
              <Text style={paper === w ? styles.paperTextOn : styles.paperText}>{t(w === 58 ? 'paper58' : 'paper80')}</Text>
            </Pressable>
          ))}
        </View>

        {error ? <Text style={styles.error}>{t(error)}</Text> : null}
        {!error && printers.length === 0 ? <Text style={styles.hint}>{t('noPrinters')}</Text> : null}
        {printers.map((p) => (
          <Pressable key={p.address} style={[styles.printer, selected === p.address && styles.printerOn]} onPress={() => void choose(p)} accessibilityRole="button">
            <Text style={styles.printerName}>{p.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Pressable style={styles.cancel} onPress={() => router.back()} accessibilityRole="button">
        <Text style={styles.cancelText}>{t('cancel')}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space[4], gap: space[3] },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg },
  hint: { fontSize: 16, lineHeight: 24, color: colors.muted },
  error: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.danger },
  papers: { flexDirection: 'row', gap: space[2] },
  paper: { flex: 1, minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  paperOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  paperText: { fontSize: 16, color: colors.fg },
  paperTextOn: { fontSize: 16, color: colors.accentOn, fontWeight: '600' },
  printer: { minHeight: 56, paddingHorizontal: space[4], borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface, justifyContent: 'center' },
  printerOn: { borderColor: colors.accent, borderWidth: 2 },
  printerName: { fontSize: 18, lineHeight: 27, color: colors.fg, fontWeight: '600' },
  cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontSize: 16, color: colors.muted },
});
