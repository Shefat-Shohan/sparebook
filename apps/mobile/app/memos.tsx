import { getRandomValues } from 'expo-crypto';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { bdToday, formatDate, formatQty, formatTaka, toBanglaDigits, uuidv7 } from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';
import { buildMemoReceipt, type ReceiptData } from '@sparebook/receipt';
import type { MemoLine, MemoRow } from '@sparebook/sync-client';
import { useReceiptActions } from '../src/printing/useReceiptActions';
import { useSession } from '../src/session/SessionProvider';
import { openShop } from '../src/shopDb';
import { colors, space } from '../src/theme';

const typeLabel: Record<string, MessageKey> = {
  sale: 'typeSale',
  purchase: 'typePurchase',
  payment_in: 'rejPaymentIn',
  payment_out: 'rejPaymentOut',
  stock_adjustment: 'typeAdjust',
};

/** One day's memos. Open one to see what was on it, and cancel it if it was a mistake. */
export default function Memos() {
  const router = useRouter();
  const { config, shops } = useSession();
  const actions = useReceiptActions();
  const { date = bdToday() } = useLocalSearchParams<{ date?: string }>();
  const [memos, setMemos] = useState<MemoRow[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [lines, setLines] = useState<MemoLine[]>([]);

  const load = useCallback(async () => {
    if (!config) return;
    const { store } = await openShop(config);
    setMemos(await store.listMemos(date));
  }, [config, date]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const toggle = useCallback(
    async (id: string) => {
      if (open === id) return setOpen(null);
      setOpen(id);
      setLines([]);
      if (!config) return;
      const { store } = await openShop(config);
      setLines(await store.memoLines(id));
    },
    [open, config],
  );

  const cancelMemo = useCallback(
    (id: string) => {
      Alert.alert(t('cancelMemo'), t('cancelMemoConfirm'), [
        { text: t('stay'), style: 'cancel' },
        {
          text: t('cancelMemo'),
          style: 'destructive',
          onPress: () => {
            if (!config) return;
            void (async () => {
              const { store, engine } = await openShop(config);
              await store.reverseDocument({ id: uuidv7(getRandomValues), targetId: id, docDate: bdToday() });
              setOpen(null);
              await load();
              void engine.sync().then(load, load); // offline is fine: the cancel stays queued and goes out later
            })();
          },
        },
      ]);
    },
    [config, load],
  );

  const shopName = shops.find((s) => s.id === config?.businessId)?.name ?? t('appName');
  const slipFor = (m: MemoRow): ReceiptData | null => buildMemoReceipt(shopName, m, lines);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.head}>
        <Text style={styles.title}>{t('memoListTitle')}</Text>
        <Text style={styles.date}>{formatDate(date)}</Text>
      </View>

      <FlatList
        data={memos}
        keyExtractor={(m) => m.id}
        ListEmptyComponent={<Text style={styles.empty}>{t('noMemos')}</Text>}
        renderItem={({ item: m }) => {
          const cancelled = m.status === 'reversed';
          const slip = open === m.id ? slipFor(m) : null;
          return (
            <View style={styles.card}>
              <Pressable style={styles.row} onPress={() => void toggle(m.id)} accessibilityRole="button">
                <View style={styles.flex}>
                  <Text style={[styles.rowTitle, cancelled && styles.struck]}>
                    {`${t(typeLabel[m.type] ?? 'memo')} · ${m.series}-${toBanglaDigits(String(m.number))}`}
                  </Text>
                  <Text style={styles.muted}>{m.party ?? t('cashCustomer')}</Text>
                </View>
                <View style={styles.right}>
                  <Text style={[styles.amount, cancelled && styles.struck]}>{formatTaka(m.total, { bnDigits: true })}</Text>
                  {cancelled ? <Text style={styles.badge}>{t('cancelledBadge')}</Text> : null}
                </View>
              </Pressable>

              {open === m.id ? (
                <View style={styles.detail}>
                  {lines.map((l, i) => (
                    <View key={`${l.itemId}-${i}`} style={styles.line}>
                      <Text style={styles.lineName} numberOfLines={2}>{l.name}</Text>
                      <Text style={styles.muted}>{`${formatQty(Math.abs(l.qtyMilli), true)} × ${formatTaka(l.rate, { bnDigits: true })}`}</Text>
                    </View>
                  ))}
                  {slip ? (
                    <View style={styles.outputRow}>
                      <Pressable style={styles.outputBtn} onPress={() => void actions.print(slip)} accessibilityRole="button">
                        <Text style={styles.outputText}>{t('printReceipt')}</Text>
                      </Pressable>
                      <Pressable style={styles.outputBtn} onPress={() => void actions.share(slip)} accessibilityRole="button">
                        <Text style={styles.outputText}>{t('shareReceipt')}</Text>
                      </Pressable>
                    </View>
                  ) : null}
                  {!cancelled ? (
                    <Pressable style={styles.cancel} onPress={() => cancelMemo(m.id)} accessibilityRole="button">
                      <Text style={styles.cancelText}>{t('cancelMemo')}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        }}
      />

      <Pressable style={styles.close} onPress={() => router.back()} accessibilityRole="button">
        <Text style={styles.muted}>{t('cancel')}</Text>
      </Pressable>
      {actions.host}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  head: { padding: space[4], gap: space[1] },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg },
  date: { fontSize: 16, lineHeight: 24, color: colors.muted },
  empty: { fontSize: 16, lineHeight: 24, color: colors.muted, padding: space[4] },
  card: { borderBottomWidth: 1, borderBottomColor: colors.border },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4] },
  rowTitle: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.fg },
  struck: { textDecorationLine: 'line-through', color: colors.muted },
  muted: { fontSize: 14, lineHeight: 21, color: colors.muted },
  right: { alignItems: 'flex-end' },
  amount: { fontSize: 18, lineHeight: 27, fontWeight: '700', color: colors.fg },
  badge: { fontSize: 14, lineHeight: 21, fontWeight: '700', color: colors.danger },
  detail: { paddingHorizontal: space[4], paddingBottom: space[3], gap: space[2], backgroundColor: colors.surface },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: space[2] },
  lineName: { flex: 1, fontSize: 16, lineHeight: 24, color: colors.fg },
  outputRow: { flexDirection: 'row', gap: space[2] },
  outputBtn: { flex: 1, minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  outputText: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.accent },
  cancel: { minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: colors.danger, alignItems: 'center', justifyContent: 'center', marginTop: space[2] },
  cancelText: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.danger },
  close: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
