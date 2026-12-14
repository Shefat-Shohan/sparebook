import { getRandomValues } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatTaka, settleCollection, uuidv7 } from '@sparebook/domain';
import { t } from '@sparebook/i18n';
import { buildPaymentReceipt, type ReceiptData } from '@sparebook/receipt';
import { useReceiptActions } from '../src/printing/useReceiptActions';
import { useSession } from '../src/session/SessionProvider';
import { openShop } from '../src/shopDb';
import { colors, space } from '../src/theme';

/** Bangladesh is UTC+6 with no daylight saving. */
const today = () => new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10);
const nowTime = () => new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(11, 16);

/**
 * Take money from a customer who owes, or (mode "pay") pay a supplier the shop owes.
 * Saved on the phone first and synced like a sale.
 */
export default function Collect() {
  const router = useRouter();
  const { config, shops } = useSession();
  const { partyId, name, due, mode } = useLocalSearchParams<{ partyId: string; name: string; due: string; mode?: string }>();
  const paying = mode === 'pay';
  const owed = Number(due) || 0;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState<ReceiptData | null>(null);
  const actions = useReceiptActions();

  const result = useMemo(() => settleCollection(owed, text), [owed, text]);
  const error = result.ok ? null : result.error === 'exceeds_due' ? t(paying ? 'errPayExceeds' : 'errCollectExceeds') : t('errPaid');

  const onSave = useCallback(async () => {
    if (!result.ok || !config || !partyId || busy) return;
    setBusy(true); // a second tap must not record the same payment twice
    const { store } = await openShop(config);
    const newId = () => uuidv7(getRandomValues);
    const payment = { id: newId(), partyId, amount: result.amount, docDate: today(), newId };
    const number = await (paying ? store.savePaymentOut(payment) : store.savePaymentIn(payment));
    // The slip shows the figure the phone now holds for this party, so it always matches the saved memo.
    const balanceAfter = (await store.listParties()).find((p) => p.id === partyId)?.balance ?? 0;
    setSlip(
      buildPaymentReceipt({
        shopName: shops.find((s) => s.id === config.businessId)?.name ?? t('appName'),
        kind: paying ? 'out' : 'in', series: paying ? 'S' : 'R', number, docDate: payment.docDate, time: nowTime(),
        partyName: name ?? '', amount: result.amount, balanceAfter,
      }),
    );
  }, [result, config, partyId, busy, paying, shops, name]);

  if (slip) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.title}>{t(paying ? 'payOutTitle' : 'collectTitle')}</Text>
        <Text style={styles.name}>{`${slip.memo} · ${name}`}</Text>
        <Text style={styles.after}>{slip.payment?.balance ? `${t(paying ? 'receiptStillOwe' : 'receiptStillDue')} ${slip.payment.balance}` : t('syncDone')}</Text>
        <View style={styles.spacer} />
        <Pressable style={styles.outputBtn} onPress={() => void actions.print(slip)} accessibilityRole="button">
          <Text style={styles.outputText}>{t('printReceipt')}</Text>
        </Pressable>
        <Pressable style={styles.outputBtn} onPress={() => void actions.share(slip)} accessibilityRole="button">
          <Text style={styles.outputText}>{t('shareReceipt')}</Text>
        </Pressable>
        <Pressable style={styles.save} onPress={() => router.back()} accessibilityRole="button">
          <Text style={styles.saveText}>{t('receiptDone')}</Text>
        </Pressable>
        {actions.host}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>{t(paying ? 'payOutTitle' : 'collectTitle')}</Text>
      <Text style={styles.name}>{name}</Text>
      <Text style={styles.due}>{`${t(paying ? 'youOwe' : 'owes')} ${formatTaka(owed, { bnDigits: true })}`}</Text>

      <Text style={styles.label}>{t(paying ? 'payOutAmount' : 'collectAmount')}</Text>
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={setText}
        placeholder={t(paying ? 'payOutAmountHint' : 'collectAmountHint')}
        placeholderTextColor={colors.muted}
        keyboardType="decimal-pad"
        autoFocus
      />
      {error && text.trim() !== '' ? <Text style={styles.error}>{error}</Text> : null}
      {result.ok ? <Text style={styles.after}>{`${t(paying ? 'youOwe' : 'dueAmount')} ${formatTaka(owed - result.amount, { bnDigits: true })}`}</Text> : null}

      <View style={styles.spacer} />
      <Pressable style={[styles.save, (!result.ok || busy) && styles.disabled]} onPress={() => void onSave()} disabled={!result.ok || busy} accessibilityRole="button">
        <Text style={styles.saveText}>{t(paying ? 'payOutSave' : 'collectSave')}</Text>
      </Pressable>
      <Pressable style={styles.link} onPress={() => router.back()} accessibilityRole="button">
        <Text style={styles.linkText}>{t('cancel')}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: space[4], gap: space[2] },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg },
  name: { fontSize: 24, lineHeight: 36, fontWeight: '700', color: colors.fg },
  due: { fontSize: 18, lineHeight: 27, fontWeight: '600', color: colors.danger },
  label: { fontSize: 14, lineHeight: 21, color: colors.muted, marginTop: space[3] },
  input: { minHeight: 56, paddingHorizontal: space[4], borderWidth: 1, borderColor: colors.border, borderRadius: 8, fontSize: 20, color: colors.fg, backgroundColor: colors.surface },
  error: { fontSize: 14, lineHeight: 21, fontWeight: '600', color: colors.danger },
  after: { fontSize: 16, lineHeight: 24, color: colors.muted },
  spacer: { flex: 1 },
  save: { minHeight: 56, borderRadius: 8, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
  outputBtn: { minHeight: 56, borderRadius: 8, borderWidth: 1, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  outputText: { color: colors.accent, fontSize: 18, lineHeight: 27, fontWeight: '600' },
  saveText: { color: colors.accentOn, fontSize: 18, lineHeight: 27, fontWeight: '600' },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 16, lineHeight: 24, color: colors.muted },
});
