import { t } from '@sparebook/i18n';
import type { ReceiptData } from '@sparebook/receipt';

/** The receipt as plain text, for the screen and for the browser's own print dialog (any printer, or save as PDF). */
export function ReceiptSlip({ data }: { data: ReceiptData }) {
  return (
    <section className="slip" aria-label={t('printReceipt')}>
      <h2>{data.shopName}</h2>
      <p>{`${t('memo')} ${data.memo}`}</p>
      <p>{data.dateTime}</p>
      {data.party ? <p>{data.party}</p> : null}
      <hr />
      {data.payment ? (
        <>
          <p className="slip-title">{t(data.payment.kind === 'in' ? 'receiptMoneyIn' : 'receiptMoneyOut')}</p>
          <Row label={t(data.payment.kind === 'in' ? 'receiptReceived' : 'receiptGiven')} value={data.payment.amount} strong />
          {data.payment.balance ? (
            <Row label={t(data.payment.kind === 'in' ? 'receiptStillDue' : 'receiptStillOwe')} value={data.payment.balance} />
          ) : null}
        </>
      ) : (
        <>
          {data.lines.map((line, i) => (
            <div key={i} className="slip-line">
              <span>{line.name}</span>
              <span>{`${line.qty} × ${line.rate}`}</span>
              <strong>{line.amount}</strong>
            </div>
          ))}
          <hr />
          {data.discount ? <Row label={t('receiptDiscount')} value={`− ${data.discount}`} /> : null}
          <Row label={t('total')} value={data.total} strong />
          <Row label={t('receiptPaid')} value={data.paid} />
          {data.due ? <Row label={t('receiptDue')} value={data.due} strong /> : null}
          {data.previousDue ? <Row label={t('receiptPreviousDue')} value={data.previousDue} /> : null}
          {data.totalDue ? <Row label={t('receiptTotalDue')} value={data.totalDue} strong /> : null}
        </>
      )}
      <hr />
      <p className="centered">{t('receiptThanks')}</p>
      <p className="centered slip-credit">{t('receiptMadeWith')}</p>
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="slip-row">
      <span>{label}</span>
      {strong ? <strong>{value}</strong> : <span>{value}</span>}
    </div>
  );
}
