import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatDate, formatTaka, toBanglaDigits } from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';
import type { RejectedChange } from '@sparebook/sync-client';
import { useSession } from '../src/session/SessionProvider';
import { openShop } from '../src/shopDb';
import { colors, space } from '../src/theme';

const kindLabel: Record<string, MessageKey> = {
  sale: 'rejSale',
  purchase: 'rejPurchase',
  payment_in: 'rejPaymentIn',
  payment_out: 'rejPaymentOut',
  stock_adjust: 'rejAdjust',
  items: 'rejItem',
  parties: 'rejParty',
  reverse: 'rejReverse',
};

const reason: Record<string, MessageKey> = {
  duplicate_number: 'whyDuplicate',
  overpaid: 'whyOverpaid',
  totals_mismatch: 'whyTotals',
  party_required_for_due: 'whyPartyRequired',
  unknown_item: 'whyUnknownItem',
  unknown_party: 'whyUnknownParty',
  forbidden: 'whyForbidden',
  invalid: 'whyInvalid',
  already_reversed: 'whyAlreadyReversed',
  not_reversible: 'whyNotReversible',
  unknown_document: 'whyUnknownDocument',
};

/** What the owner sees for one refused change: what it was, when, how much, and why the server said no. */
function describe(r: RejectedChange) {
  const data = r.change.data as { series?: string; number?: number; doc_date?: string; total?: number };
  const parts = [
    data.series && data.number ? `${data.series}-${toBanglaDigits(String(data.number))}` : null,
    data.doc_date ? formatDate(data.doc_date) : null,
    typeof data.total === 'number' ? formatTaka(data.total, { bnDigits: true }) : null,
  ].filter(Boolean);
  return { title: t(kindLabel[r.change.table] ?? 'whyUnknown'), detail: parts.join(' · '), why: t(reason[r.code] ?? 'whyUnknown') };
}

/** Everything the server refused. Each one is fixed (a duplicate memo number) or discarded, never silently lost. */
export default function Rejected() {
  const router = useRouter();
  const { config } = useSession();
  const [rows, setRows] = useState<RejectedChange[]>([]);

  const load = useCallback(async () => {
    if (!config) return;
    const { store } = await openShop(config);
    setRows(await store.listRejected());
  }, [config]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const onRetry = useCallback(
    async (seq: number) => {
      if (!config) return;
      const { store, engine } = await openShop(config);
      await store.retryWithNewNumber(seq);
      await load();
      void engine.sync().then(load, load); // offline is fine: it stays queued and goes out later
    },
    [config, load],
  );

  const onDiscard = useCallback(
    (seq: number) => {
      Alert.alert(t('discard'), t('discardConfirm'), [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('discard'),
          style: 'destructive',
          onPress: () => {
            if (!config) return;
            void openShop(config).then(({ store }) => store.discardRejected(seq)).then(load);
          },
        },
      ]);
    },
    [config, load],
  );

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('rejectedTitle')}</Text>
        <Text style={styles.muted}>{t('rejectedHint')}</Text>
        {rows.length === 0 ? <Text style={styles.ok}>{t('rejectedNone')}</Text> : null}

        {rows.map((r) => {
          const d = describe(r);
          return (
            <View key={r.seq} style={styles.card}>
              <Text style={styles.cardTitle}>{d.title}</Text>
              {d.detail ? <Text style={styles.muted}>{d.detail}</Text> : null}
              <Text style={styles.why}>{d.why}</Text>
              <View style={styles.actions}>
                {r.code === 'duplicate_number' ? (
                  <Pressable style={styles.primary} onPress={() => void onRetry(r.seq)} accessibilityRole="button">
                    <Text style={styles.primaryText}>{t('retryNewNumber')}</Text>
                  </Pressable>
                ) : null}
                <Pressable style={styles.secondary} onPress={() => onDiscard(r.seq)} accessibilityRole="button">
                  <Text style={styles.secondaryText}>{t('discard')}</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </ScrollView>
      <Pressable style={styles.close} onPress={() => router.back()} accessibilityRole="button">
        <Text style={styles.muted}>{t('cancel')}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space[4], gap: space[3] },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg },
  muted: { fontSize: 14, lineHeight: 21, color: colors.muted },
  ok: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.success },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: space[4], gap: space[1], backgroundColor: colors.surface },
  cardTitle: { fontSize: 18, lineHeight: 27, fontWeight: '700', color: colors.fg },
  why: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.danger },
  actions: { gap: space[2], marginTop: space[2] },
  primary: { minHeight: 48, borderRadius: 8, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: colors.accentOn, fontSize: 16, lineHeight: 24, fontWeight: '600' },
  secondary: { minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 16, lineHeight: 24, color: colors.danger },
  close: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
