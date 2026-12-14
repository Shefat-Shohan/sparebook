import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { bdToday, formatDate, formatQty, formatTaka, shiftDate, toBanglaDigits } from '@sparebook/domain';
import { t } from '@sparebook/i18n';
import type { DailyReport, Outstanding } from '@sparebook/sync-client';
import { useSession } from '../src/session/SessionProvider';
import { openShop } from '../src/shopDb';
import { colors, space } from '../src/theme';

const money = (v: number) => formatTaka(v, { bnDigits: true });

/** One day's totals, worked out on the phone from its own data, so it works with no internet. */
export default function Report() {
  const router = useRouter();
  const { config } = useSession();
  const [date, setDate] = useState(bdToday);
  const [report, setReport] = useState<DailyReport | null>(null);
  const [owing, setOwing] = useState<Outstanding | null>(null);

  // Reload when the day changes and whenever this screen comes back into view.
  useFocusEffect(
    useCallback(() => {
      if (!config) return;
      let alive = true;
      void openShop(config).then(async ({ store }) => {
        const [r, o] = await Promise.all([store.dailyReport(date), store.outstanding()]);
        if (alive) {
          setReport(r);
          setOwing(o);
        }
      });
      return () => {
        alive = false;
      };
    }, [config, date]),
  );

  const isToday = date === bdToday();

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.nav}>
        <Pressable style={styles.navBtn} onPress={() => setDate((d) => shiftDate(d, -1))} accessibilityRole="button" accessibilityLabel="‹">
          <Text style={styles.navText}>‹</Text>
        </Pressable>
        <Pressable style={styles.navCenter} onPress={() => setDate(bdToday())} accessibilityRole="button">
          <Text style={styles.title}>{t('reportTitle')}</Text>
          <Text style={styles.date}>{`${formatDate(date)}${isToday ? ` · ${t('today')}` : ''}`}</Text>
        </Pressable>
        <Pressable style={[styles.navBtn, isToday && styles.disabled]} onPress={() => setDate((d) => shiftDate(d, 1))} disabled={isToday} accessibilityRole="button" accessibilityLabel="›">
          <Text style={styles.navText}>›</Text>
        </Pressable>
      </View>

      {report ? (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.hero}>
            <Text style={styles.heroLabel}>{`${t('salesLabel')} · ${toBanglaDigits(String(report.sales.count))} ${t('memosCount')}`}</Text>
            <Text style={styles.heroValue}>{money(report.sales.total)}</Text>
          </View>
          {report.sales.count === 0 ? <Text style={styles.muted}>{t('noSalesToday')}</Text> : null}
          <Pressable style={styles.memoLink} onPress={() => router.push({ pathname: '/memos', params: { date } })} accessibilityRole="button">
            <Text style={styles.memoLinkText}>{t('memoListLink')}</Text>
          </Pressable>
          <Pressable style={styles.memoLink} onPress={() => router.push('/devices')} accessibilityRole="button">
            <Text style={styles.memoLinkText}>{t('devicesLink')}</Text>
          </Pressable>

          <Row label={t('profitLabel')} value={money(report.profit)} strong good={report.profit >= 0} />
          {report.sales.discount > 0 ? <Row label={t('discountLabel')} value={money(report.sales.discount)} /> : null}
          {report.sales.due > 0 ? <Row label={t('newDueToday')} value={money(report.sales.due)} bad /> : null}

          <Text style={styles.section}>{t('cash')}</Text>
          <Row label={t('cashIn')} value={money(report.cash.in)} />
          <Row label={t('cashOut')} value={money(report.cash.out)} />
          <Row label={t('cashNet')} value={money(report.cash.net)} strong />
          {report.collected.total > 0 ? <Row label={t('collectedLabel')} value={money(report.collected.total)} /> : null}
          {report.purchases.total > 0 ? <Row label={t('purchasedLabel')} value={money(report.purchases.total)} /> : null}
          {report.paidToSuppliers.total > 0 ? <Row label={t('paidSuppliersLabel')} value={money(report.paidToSuppliers.total)} /> : null}
          {report.stockAdjustment !== 0 ? <Row label={t('stockAdjustLabel')} value={money(report.stockAdjustment)} bad={report.stockAdjustment < 0} /> : null}

          {report.topItems.length > 0 ? (
            <>
              <Text style={styles.section}>{t('topItemsLabel')}</Text>
              {report.topItems.map((item) => (
                <View key={item.itemId} style={styles.row}>
                  <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
                  <Text style={styles.rowQty}>{formatQty(item.qtyMilli, true)}</Text>
                  <Text style={styles.rowValue}>{money(item.amount)}</Text>
                </View>
              ))}
            </>
          ) : null}

          {owing ? (
            <>
              <Text style={styles.section}>{t('customer')} / {t('supplier')}</Text>
              <Row label={t('totalReceivable')} value={money(owing.receivable)} />
              <Row label={t('totalPayable')} value={money(owing.payable)} />
            </>
          ) : null}
        </ScrollView>
      ) : null}

      <Pressable style={styles.close} onPress={() => router.back()} accessibilityRole="button">
        <Text style={styles.closeText}>{t('cancel')}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

function Row({ label, value, strong, good, bad }: { label: string; value: string; strong?: boolean; good?: boolean; bad?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowName, strong && styles.strong]}>{label}</Text>
      <Text style={[styles.rowValue, strong && styles.strong, good && styles.good, bad && styles.bad]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[2], paddingTop: space[2] },
  navBtn: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  navText: { fontSize: 32, lineHeight: 36, color: colors.accent },
  navCenter: { flex: 1, alignItems: 'center', minHeight: 56, justifyContent: 'center' },
  disabled: { opacity: 0.25 },
  title: { fontSize: 16, lineHeight: 24, color: colors.muted },
  date: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg },
  content: { padding: space[4], gap: space[2] },
  hero: { backgroundColor: colors.surface, borderRadius: 8, padding: space[4], gap: space[1], borderWidth: 1, borderColor: colors.border },
  heroLabel: { fontSize: 16, lineHeight: 24, color: colors.muted },
  heroValue: { fontSize: 32, lineHeight: 48, fontWeight: '700', color: colors.fg },
  muted: { fontSize: 16, lineHeight: 24, color: colors.muted },
  memoLink: { minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  memoLinkText: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.accent },
  section: { fontSize: 14, lineHeight: 21, fontWeight: '700', color: colors.muted, marginTop: space[3] },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space[2], borderBottomWidth: 1, borderBottomColor: colors.border },
  rowName: { flex: 1, fontSize: 16, lineHeight: 24, color: colors.fg },
  rowQty: { fontSize: 14, lineHeight: 21, color: colors.muted },
  rowValue: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.fg },
  strong: { fontSize: 18, lineHeight: 27, fontWeight: '700' },
  good: { color: colors.success },
  bad: { color: colors.danger },
  close: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 16, lineHeight: 24, color: colors.muted },
});
