import type { ComponentRef, Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { t } from '@sparebook/i18n';
import { PAPER_DOTS, type PaperWidth, type ReceiptData } from '@sparebook/receipt';

interface Props {
  data: ReceiptData;
  paper: PaperWidth;
  ref?: Ref<ComponentRef<typeof View>>;
}

/**
 * The receipt as the shop's customer sees it. It is drawn with the phone's own text engine, so Bangla
 * conjuncts are shaped correctly, then captured as a picture and printed as graphics. One layout unit is
 * one printer dot (8 dots per mm), and the colours are strictly black on white.
 */
export function ReceiptView({ data, paper, ref }: Props) {
  return (
    <View ref={ref} collapsable={false} style={[styles.paper, { width: PAPER_DOTS[paper] }]}>
      <Text style={styles.shop}>{data.shopName}</Text>
      <Text style={styles.meta}>{`${t('memo')} ${data.memo}`}</Text>
      <Text style={styles.meta}>{data.dateTime}</Text>
      {data.party ? <Text style={styles.meta}>{data.party}</Text> : null}
      <View style={styles.rule} />

      {data.payment ? (
        <>
          <Text style={styles.title}>{t(data.payment.kind === 'in' ? 'receiptMoneyIn' : 'receiptMoneyOut')}</Text>
          <Row label={t(data.payment.kind === 'in' ? 'receiptReceived' : 'receiptGiven')} value={data.payment.amount} strong />
          {data.payment.balance ? (
            <Row label={t(data.payment.kind === 'in' ? 'receiptStillDue' : 'receiptStillOwe')} value={data.payment.balance} />
          ) : null}
        </>
      ) : null}

      {data.lines.map((line, i) => (
        <View key={i} style={styles.line}>
          <Text style={styles.name}>{line.name}</Text>
          <View style={styles.row}>
            <Text style={styles.qty}>{`${line.qty} × ${line.rate}`}</Text>
            <Text style={styles.amount}>{line.amount}</Text>
          </View>
        </View>
      ))}

      {data.payment ? null : (
        <>
          <View style={styles.rule} />
          {data.discount ? <Row label={t('receiptDiscount')} value={`− ${data.discount}`} /> : null}
          <Row label={t('total')} value={data.total} strong />
          <Row label={t('receiptPaid')} value={data.paid} />
          {data.due ? <Row label={t('receiptDue')} value={data.due} strong /> : null}
          {data.previousDue ? <Row label={t('receiptPreviousDue')} value={data.previousDue} /> : null}
          {data.totalDue ? <Row label={t('receiptTotalDue')} value={data.totalDue} strong /> : null}
        </>
      )}
      <View style={styles.rule} />
      <Text style={styles.thanks}>{t('receiptThanks')}</Text>
      <Text style={styles.credit}>{t('receiptMadeWith')}</Text>
    </View>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={strong ? styles.totalLabel : styles.label}>{label}</Text>
      <Text style={strong ? styles.totalValue : styles.value}>{value}</Text>
    </View>
  );
}

const BLACK = '#000000';
const styles = StyleSheet.create({
  paper: { backgroundColor: '#ffffff', paddingHorizontal: 8, paddingVertical: 12 },
  shop: { color: BLACK, fontSize: 30, lineHeight: 44, fontWeight: '700', textAlign: 'center' },
  meta: { color: BLACK, fontSize: 22, lineHeight: 33, textAlign: 'center' },
  title: { color: BLACK, fontSize: 26, lineHeight: 39, fontWeight: '700', textAlign: 'center', marginBottom: 6 },
  rule: { borderTopWidth: 2, borderTopColor: BLACK, marginVertical: 8 },
  line: { marginBottom: 6 },
  name: { color: BLACK, fontSize: 24, lineHeight: 36 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  qty: { color: BLACK, fontSize: 22, lineHeight: 33 },
  amount: { color: BLACK, fontSize: 24, lineHeight: 36, fontWeight: '700' },
  label: { color: BLACK, fontSize: 24, lineHeight: 36 },
  value: { color: BLACK, fontSize: 24, lineHeight: 36 },
  totalLabel: { color: BLACK, fontSize: 28, lineHeight: 42, fontWeight: '700' },
  totalValue: { color: BLACK, fontSize: 28, lineHeight: 42, fontWeight: '700' },
  thanks: { color: BLACK, fontSize: 22, lineHeight: 33, textAlign: 'center' },
  credit: { color: BLACK, fontSize: 18, lineHeight: 27, textAlign: 'center', marginTop: 4 },
});
