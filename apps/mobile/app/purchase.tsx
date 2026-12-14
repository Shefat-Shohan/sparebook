import { getRandomValues } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  buildPurchasePush, formatQty, formatTaka, parseQty, parseTaka, purchaseTotal, settlePayment, uuidv7,
  type PurchaseLine,
} from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';
import { buildIndex, search } from '@sparebook/search';
import { useSession } from '../src/session/SessionProvider';
import { openShop } from '../src/shopDb';
import { colors, space } from '../src/theme';

interface BuyItem {
  id: string;
  name: string;
  code: string | null;
  cost: number;
  stockMilli: number;
}

interface Row {
  itemId: string;
  name: string;
  qtyText: string;
  costText: string;
}

const newId = () => uuidv7(getRandomValues);
/** Bangladesh is UTC+6 with no daylight saving. */
const today = () => new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10);
/** 21000 poisha as "210", 21050 as "210.5": the last buying price, prefilled in a box the shopkeeper can edit. */
const takaText = (poisha: number) => String(poisha / 100);

/** Record stock bought from a supplier. Stock, cost and what is owed update on saving. */
export default function Purchase() {
  const router = useRouter();
  const { config } = useSession();
  const { partyId, partyName } = useLocalSearchParams<{ partyId?: string; partyName?: string }>();

  const [items, setItems] = useState<BuyItem[]>([]);
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [supplier, setSupplier] = useState<{ id: string; name: string } | null>(null);
  const [paidText, setPaidText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!config) return;
    void openShop(config)
      .then(({ store }) => store.listItems())
      .then((rows) => setItems(rows.map((r) => ({ id: r.id, name: r.name, code: r.code, cost: r.cost, stockMilli: r.stockMilli }))));
  }, [config]);

  // The supplier chosen on the party screen comes back as route params ('' means a cash purchase).
  useEffect(() => {
    if (partyId === undefined) return;
    setSupplier(partyId ? { id: partyId, name: partyName ?? '' } : null);
    router.setParams({ partyId: undefined, partyName: undefined });
  }, [partyId, partyName, router]);

  const index = useMemo(() => buildIndex(items), [items]);
  const results = useMemo(() => (query.trim() ? (search(index, query, 8) as BuyItem[]) : []), [index, query]);

  const addRow = useCallback((item: BuyItem) => {
    setRows((rs) =>
      rs.some((r) => r.itemId === item.id)
        ? rs
        : [...rs, { itemId: item.id, name: item.name, qtyText: '1', costText: item.cost > 0 ? takaText(item.cost) : '' }],
    );
    setQuery('');
  }, []);

  const patchRow = useCallback((itemId: string, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.itemId === itemId ? { ...r, ...patch } : r)));
  }, []);

  const parsed = useMemo(() => {
    const lines: PurchaseLine[] = [];
    let bad = false;
    for (const r of rows) {
      const qtyMilli = parseQty(r.qtyText);
      const cost = parseTaka(r.costText);
      if (qtyMilli === null || cost === null) bad = true;
      else lines.push({ itemId: r.itemId, qtyMilli, cost });
    }
    return { lines, bad };
  }, [rows]);

  const total = purchaseTotal(parsed.lines);
  const payment = useMemo(() => settlePayment(total, paidText, supplier !== null), [total, paidText, supplier]);
  const paymentError: MessageKey | null = payment.ok
    ? null
    : ({ paid_invalid: 'errPaid', overpaid: 'errOverpaid', party_required: 'errSupplierRequired' } as const)[payment.error];

  const canSave = rows.length > 0 && !parsed.bad && payment.ok && !busy;

  const onSave = useCallback(async () => {
    if (!canSave || !payment.ok || !config) return;
    setBusy(true); // a second tap must not record the same purchase twice
    const { store } = await openShop(config);
    const number = await store.nextNumber('P');
    await store.savePurchase(
      buildPurchasePush(parsed.lines, {
        id: newId(), series: 'P', number, docDate: today(), partyId: supplier?.id ?? null, paid: payment.paid, newId,
      }),
    );
    router.back();
  }, [canSave, payment, config, parsed.lines, supplier, router]);

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{t('purchaseTitle')}</Text>

        <Pressable style={styles.supplierRow} onPress={() => router.push({ pathname: '/party', params: { for: 'purchase' } })} accessibilityRole="button">
          <Text style={styles.muted}>{t('supplier')}</Text>
          <Text style={styles.supplierName}>{supplier?.name ?? t('cashSupplier')}</Text>
        </Pressable>

        <TextInput
          style={styles.input}
          value={query}
          onChangeText={setQuery}
          placeholder={t('searchItemToBuy')}
          placeholderTextColor={colors.muted}
          autoCorrect={false}
          autoCapitalize="none"
        />
        {results.map((item) => (
          <Pressable key={item.id} style={styles.result} onPress={() => addRow(item)} accessibilityRole="button">
            <Text style={styles.resultName}>{item.name}</Text>
            <Text style={styles.muted}>{`${t('stock')} ${formatQty(Math.max(0, item.stockMilli), true)}`}</Text>
          </Pressable>
        ))}

        {rows.map((r) => (
          <View key={r.itemId} style={styles.line}>
            <Text style={styles.lineName}>{r.name}</Text>
            <View style={styles.lineInputs}>
              <View style={styles.flex}>
                <Text style={styles.muted}>{t('qtyLabel')}</Text>
                <TextInput style={styles.input} value={r.qtyText} onChangeText={(v) => patchRow(r.itemId, { qtyText: v })} keyboardType="decimal-pad" />
              </View>
              <View style={styles.flex}>
                <Text style={styles.muted}>{t('unitCostLabel')}</Text>
                <TextInput style={styles.input} value={r.costText} onChangeText={(v) => patchRow(r.itemId, { costText: v })} keyboardType="decimal-pad" />
              </View>
              <Pressable style={styles.remove} onPress={() => setRows((rs) => rs.filter((x) => x.itemId !== r.itemId))} accessibilityRole="button" accessibilityLabel={t('remove')}>
                <Text style={styles.removeText}>×</Text>
              </Pressable>
            </View>
          </View>
        ))}
        {parsed.bad ? <Text style={styles.error}>{`${t('errQty')} / ${t('errUnitCost')}`}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>{t('buyTotal')}</Text>
          <Text style={styles.totalAmount}>{formatTaka(total, { bnDigits: true })}</Text>
        </View>
        {rows.length > 0 ? (
          <>
            <TextInput
              style={styles.input}
              value={paidText}
              onChangeText={setPaidText}
              placeholder={`${t('paidToSupplier')} · ${t('paidNowHint')}`}
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
            />
            {payment.ok && payment.due > 0 ? <Text style={styles.due}>{`${t('youOwe')} ${formatTaka(payment.due, { bnDigits: true })}`}</Text> : null}
            {paymentError ? <Text style={styles.error}>{t(paymentError)}</Text> : null}
          </>
        ) : null}
        <Pressable style={[styles.save, !canSave && styles.disabled]} onPress={() => void onSave()} disabled={!canSave} accessibilityRole="button">
          <Text style={styles.saveText}>{t('savePurchase')}</Text>
        </Pressable>
        <Pressable style={styles.link} onPress={() => router.back()} accessibilityRole="button">
          <Text style={styles.muted}>{t('cancel')}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: { padding: space[4], gap: space[3] },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg },
  muted: { fontSize: 14, lineHeight: 21, color: colors.muted },
  supplierRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: space[4] },
  supplierName: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.accent },
  input: { minHeight: 48, paddingHorizontal: space[3], borderWidth: 1, borderColor: colors.border, borderRadius: 8, fontSize: 16, color: colors.fg, backgroundColor: colors.surface },
  result: { minHeight: 56, paddingHorizontal: space[4], justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: colors.border },
  resultName: { fontSize: 16, lineHeight: 24, color: colors.fg },
  line: { gap: space[1], paddingBottom: space[3], borderBottomWidth: 1, borderBottomColor: colors.border },
  lineName: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.fg },
  lineInputs: { flexDirection: 'row', gap: space[2], alignItems: 'flex-end' },
  remove: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 28, lineHeight: 32, color: colors.muted },
  error: { fontSize: 14, lineHeight: 21, fontWeight: '600', color: colors.danger },
  due: { fontSize: 16, lineHeight: 24, fontWeight: '700', color: colors.danger },
  footer: { padding: space[4], gap: space[2], borderTopWidth: 1, borderTopColor: colors.border },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { fontSize: 16, lineHeight: 24, color: colors.muted },
  totalAmount: { fontSize: 24, lineHeight: 36, fontWeight: '700', color: colors.fg },
  save: { minHeight: 56, borderRadius: 8, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
  saveText: { color: colors.accentOn, fontSize: 18, lineHeight: 27, fontWeight: '600' },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
