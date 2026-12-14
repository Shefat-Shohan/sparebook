import { FlashList } from '@shopify/flash-list';
import { getRandomValues } from 'expo-crypto';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  addItem, buildSalePush, cartTotals, emptyCart, formatTaka, setQty, settlePayment, toBanglaDigits, uuidv7, type Cart,
} from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';
import { buildReceipt, type ReceiptData } from '@sparebook/receipt';
import { buildIndex, search } from '@sparebook/search';
import { CartRow } from '../src/components/CartRow';
import { ResultRow } from '../src/components/ResultRow';
import { PermissionDenied, PrinterUnavailable } from '../src/printing/bluetooth';
import { loadPrinter } from '../src/printing/settings';
import { useReceiptOutput } from '../src/printing/useReceiptOutput';
import { useSession } from '../src/session/SessionProvider';
import { colors, space } from '../src/theme';
import type { CounterItem } from '../src/types';
import { useShop } from '../src/useShop';

const newId = () => uuidv7(getRandomValues);
/** Bangladesh is UTC+6 with no daylight saving. */
const today = () => new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10);
const nowTime = () => new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(11, 16);

export default function CounterSale() {
  const { config, shops, signOut, tokenRejected } = useSession();
  // The Gate only shows this screen when signed in with a shop, so config is always set here.
  const { items, ready, status, syncState, saveSale, refresh } = useShop(config!, tokenRejected);
  const router = useRouter();
  const { addedItemId } = useLocalSearchParams<{ addedItemId?: string }>();
  const handledItemId = useRef<string | null>(null);
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<Cart>(emptyCart);
  const [savedNumber, setSavedNumber] = useState<number | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ReceiptData | null>(null);
  const [party, setParty] = useState<{ id: string; name: string; balance: number } | null>(null);
  const [paidText, setPaidText] = useState('');
  const receiptOutput = useReceiptOutput();

  const index = useMemo(() => buildIndex(items), [items]);
  const quickItems = useMemo(() => items.slice(0, 6), [items]);
  const results = useMemo(() => search(index, query, 20) as CounterItem[], [index, query]);
  const { total } = cartTotals(cart);
  const isSearching = query.trim().length > 0;

  const onAdd = useCallback((item: CounterItem) => {
    setCart((c) => addItem(c, { id: item.id, name: item.name, rate: item.rate }));
    setQuery('');
    setSavedNumber(null);
    setLastReceipt(null);
  }, []);

  // Coming back from the add-item screen: pick up the new item and put it in the sale.
  useFocusEffect(useCallback(() => void refresh(), [refresh]));
  useEffect(() => {
    if (!addedItemId || handledItemId.current === addedItemId) return;
    const item = items.find((i) => i.id === addedItemId);
    if (!item) return; // not loaded yet; this runs again when the items refresh
    handledItemId.current = addedItemId;
    onAdd(item);
    router.setParams({ addedItemId: undefined });
  }, [addedItemId, items, onAdd, router]);

  const onAddNew = useCallback(() => {
    const typed = query.trim();
    router.push({ pathname: '/add-item', params: typed ? { name: typed } : {} });
  }, [query, router]);

  const onChangeQty = useCallback((itemId: string, qtyMilli: number) => {
    setCart((c) => setQty(c, itemId, qtyMilli));
  }, []);

  // The customer chosen on the party screen comes back as route params ('' means cash customer).
  const { partyId, partyName, partyBalance } = useLocalSearchParams<{ partyId?: string; partyName?: string; partyBalance?: string }>();
  useEffect(() => {
    if (partyId === undefined) return;
    setParty(partyId ? { id: partyId, name: partyName ?? '', balance: Number(partyBalance) || 0 } : null);
    router.setParams({ partyId: undefined, partyName: undefined, partyBalance: undefined });
  }, [partyId, partyName, partyBalance, router]);

  const payment = useMemo(() => settlePayment(total, paidText, party !== null), [total, paidText, party]);
  const paymentError: MessageKey | null = payment.ok
    ? null
    : ({ paid_invalid: 'errPaid', overpaid: 'errOverpaid', party_required: 'errPartyRequired' } as const)[payment.error];

  const onSave = useCallback(async () => {
    if (!payment.ok) return;
    const sale = cart;
    const customer = party;
    const { paid } = payment;
    // clear at once so a double tap cannot save the same memo twice
    setCart(emptyCart);
    setParty(null);
    setPaidText('');
    const number = await saveSale((n) =>
      buildSalePush(sale, { id: newId(), series: 'A', number: n, docDate: today(), newId, partyId: customer?.id ?? null, paid }),
    );
    setSavedNumber(number);
    setLastReceipt(
      buildReceipt({
        shopName: shops.find((s) => s.id === config?.businessId)?.name ?? t('appName'),
        series: 'A', number, docDate: today(), time: nowTime(),
        lines: sale.lines, discount: 0, paid, partyName: customer?.name ?? null, previousDue: customer?.balance ?? 0,
      }),
    );
  }, [cart, party, payment, saveSale, shops, config]);

  const onOutputError = useCallback((e: unknown) => {
    const key = e instanceof PermissionDenied ? 'errPrintPermission' : e instanceof PrinterUnavailable ? 'errPrintUnavailable' : 'errPrint';
    Alert.alert(t('printReceipt'), t(key));
  }, []);

  const onPrint = useCallback(async () => {
    if (!lastReceipt) return;
    const printer = await loadPrinter();
    if (!printer) return router.push('/printer'); // first time: choose a printer, then tap print again
    try {
      await receiptOutput.print(lastReceipt, printer);
    } catch (e) {
      onOutputError(e);
    }
  }, [lastReceipt, receiptOutput, router, onOutputError]);

  const onShare = useCallback(async () => {
    if (!lastReceipt) return;
    try {
      await receiptOutput.share(lastReceipt);
    } catch (e) {
      onOutputError(e);
    }
  }, [lastReceipt, receiptOutput, onOutputError]);

  const canSave = ready && cart.lines.length > 0 && payment.ok;
  const pendingText = status.pending > 0 ? `${t('syncPending')} ${toBanglaDigits(String(status.pending))}` : t('syncDone');
  const statusText = syncState === 'error' ? `${t('syncProblem')} · ${pendingText}` : pendingText;

  const onLogout = useCallback(() => {
    if (status.pending === 0) return void signOut();
    Alert.alert(t('logout'), t('logoutWarning'), [
      { text: t('stay'), style: 'cancel' },
      { text: t('logout'), style: 'destructive', onPress: () => void signOut() },
    ]);
  }, [status.pending, signOut]);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('newMemo')}</Text>
        <Text style={syncState === 'error' ? styles.statusBad : styles.status}>{statusText}</Text>
      </View>
      {status.failed > 0 ? (
        <Pressable style={styles.rejectedBar} onPress={() => router.push('/rejected')} accessibilityRole="button">
          <Text style={styles.statusBad}>{`${toBanglaDigits(String(status.failed))} ${t('rejectedLink')}`}</Text>
        </Pressable>
      ) : null}
      <View style={styles.actions}>
        <Pressable style={styles.action} onPress={() => router.push('/purchase')} accessibilityRole="button">
          <Text style={styles.buyText}>{t('buy')}</Text>
        </Pressable>
        <Pressable style={styles.action} onPress={() => router.push('/stock')} accessibilityRole="button">
          <Text style={styles.buyText}>{t('stockCount')}</Text>
        </Pressable>
        <Pressable style={styles.action} onPress={() => router.push('/report')} accessibilityRole="button">
          <Text style={styles.buyText}>{t('report')}</Text>
        </Pressable>
        <Pressable style={styles.action} onPress={onLogout} accessibilityRole="button">
          <Text style={styles.logoutText}>{t('logout')}</Text>
        </Pressable>
      </View>

      <TextInput
        style={styles.search}
        value={query}
        onChangeText={setQuery}
        placeholder={t('searchPlaceholder')}
        placeholderTextColor={colors.muted}
        autoFocus
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
      />

      <View style={styles.body}>
        {isSearching ? (
          <FlashList
            data={results}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => <ResultRow item={item} onAdd={onAdd} />}
            ListEmptyComponent={
              <View>
                <Text style={styles.hint}>{t('noResults')}</Text>
                <Pressable style={styles.addNew} onPress={onAddNew} accessibilityRole="button">
                  <Text style={styles.addNewText}>{`+ ${t('addItem')}: ${query.trim()}`}</Text>
                </Pressable>
              </View>
            }
          />
        ) : cart.lines.length > 0 ? (
          <FlashList
            data={cart.lines}
            keyExtractor={(line) => line.itemId}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => <CartRow line={item} onChangeQty={onChangeQty} />}
          />
        ) : (
          <View style={styles.quick}>
            <Text style={styles.hint}>{t('emptyCart')}</Text>
            <Pressable style={styles.addNew} onPress={onAddNew} accessibilityRole="button">
              <Text style={styles.addNewText}>{`+ ${t('addItem')}`}</Text>
            </Pressable>
            <Text style={styles.quickLabel}>{t('recentItems')}</Text>
            <View style={styles.tiles}>
              {quickItems.map((item) => (
                <Pressable key={item.id} style={styles.tile} onPress={() => onAdd(item)} accessibilityRole="button">
                  <Text style={styles.tileName} numberOfLines={2}>{item.name}</Text>
                  <Text style={styles.tilePrice}>{formatTaka(item.rate, { bnDigits: true })}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </View>

      <View style={styles.footer}>
        {savedNumber !== null ? (
          <Text style={styles.saved}>{`✓ ${t('saved')} · ${t('memo')} ${toBanglaDigits(String(savedNumber))}`}</Text>
        ) : null}
        {lastReceipt ? (
          <View style={styles.outputRow}>
            <Pressable style={styles.outputBtn} onPress={() => void onPrint()} accessibilityRole="button">
              <Text style={styles.outputText}>{t('printReceipt')}</Text>
            </Pressable>
            <Pressable style={styles.outputBtn} onPress={() => void onShare()} accessibilityRole="button">
              <Text style={styles.outputText}>{t('shareReceipt')}</Text>
            </Pressable>
          </View>
        ) : null}
        <Pressable style={styles.partyRow} onPress={() => router.push('/party')} accessibilityRole="button">
          <Text style={styles.partyLabel}>{t('customer')}</Text>
          <Text style={styles.partyName}>{party?.name ?? t('cashCustomer')}</Text>
        </Pressable>
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>{t('total')}</Text>
          <Text style={styles.totalAmount}>{formatTaka(total, { bnDigits: true })}</Text>
        </View>
        {cart.lines.length > 0 ? (
          <View style={styles.paidRow}>
            <TextInput
              style={styles.paidInput}
              value={paidText}
              onChangeText={setPaidText}
              placeholder={`${t('paidNow')} · ${t('paidNowHint')}`}
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
            />
            {payment.ok && payment.due > 0 ? (
              <Text style={styles.dueText}>{`${t('dueAmount')} ${formatTaka(payment.due, { bnDigits: true })}`}</Text>
            ) : null}
            {paymentError ? <Text style={styles.statusBad}>{t(paymentError)}</Text> : null}
          </View>
        ) : null}
        <Pressable
          style={[styles.save, !canSave && styles.saveDisabled]}
          onPress={onSave}
          disabled={!canSave}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSave }}
        >
          <Text style={styles.saveText}>{t('save')}</Text>
        </Pressable>
      </View>
      {receiptOutput.host}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  partyRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: space[4] },
  partyLabel: { fontSize: 14, lineHeight: 21, color: colors.muted },
  partyName: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.accent },
  paidRow: { gap: space[1] },
  paidInput: { minHeight: 48, paddingHorizontal: space[4], borderWidth: 1, borderColor: colors.border, borderRadius: 8, fontSize: 16, color: colors.fg, backgroundColor: colors.surface },
  dueText: { fontSize: 16, lineHeight: 24, fontWeight: '700', color: colors.danger },
  outputRow: { flexDirection: 'row', gap: space[2] },
  outputBtn: { flex: 1, minHeight: 48, borderWidth: 1, borderColor: colors.accent, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  outputText: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.accent },
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space[4], paddingTop: space[3] },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg },
  status: { fontSize: 14, lineHeight: 21, color: colors.muted },
  statusBad: { fontSize: 14, lineHeight: 21, fontWeight: '600', color: colors.danger },
  rejectedBar: { minHeight: 48, justifyContent: 'center', marginHorizontal: space[4], paddingHorizontal: space[3], borderRadius: 8, borderWidth: 1, borderColor: colors.danger },
  actions: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: space[2] },
  action: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  buyText: { fontSize: 14, lineHeight: 21, fontWeight: '600', color: colors.accent },
  logoutText: { fontSize: 14, lineHeight: 21, color: colors.muted },
  search: {
    minHeight: 52, marginHorizontal: space[4], marginVertical: space[3], paddingHorizontal: space[4],
    borderWidth: 1, borderColor: colors.border, borderRadius: 8, fontSize: 16, color: colors.fg, backgroundColor: colors.surface,
  },
  body: { flex: 1 },
  hint: { fontSize: 16, lineHeight: 24, color: colors.muted, textAlign: 'center', padding: space[6] },
  addNew: {
    minHeight: 56, marginHorizontal: space[4], marginBottom: space[3], borderWidth: 1, borderColor: colors.accent,
    borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[4],
  },
  addNewText: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.accent },
  quick: { paddingHorizontal: space[4] },
  quickLabel: { fontSize: 14, lineHeight: 21, color: colors.muted, marginBottom: space[2] },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  tile: {
    width: '48.5%', minHeight: 72, padding: space[3], borderWidth: 1, borderColor: colors.border,
    borderRadius: 8, backgroundColor: colors.surface, justifyContent: 'space-between',
  },
  tileName: { fontSize: 15, lineHeight: 22, color: colors.fg },
  tilePrice: { fontSize: 15, lineHeight: 22, fontWeight: '700', color: colors.accent },
  footer: { padding: space[4], gap: space[3], borderTopWidth: 1, borderTopColor: colors.border },
  saved: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.success },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { fontSize: 16, lineHeight: 24, color: colors.muted },
  totalAmount: { fontSize: 28, lineHeight: 42, fontWeight: '700', color: colors.fg },
  save: { minHeight: 56, borderRadius: 8, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  saveDisabled: { opacity: 0.4 },
  saveText: { color: colors.accentOn, fontSize: 18, lineHeight: 27, fontWeight: '600' },
});
