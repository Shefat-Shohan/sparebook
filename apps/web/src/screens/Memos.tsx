import { useCallback, useEffect, useState } from 'react';
import { bdToday, formatDate, formatQty, formatTaka, shiftDate, toBanglaDigits, uuidv7 } from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';
import { buildMemoReceipt, type ReceiptData } from '@sparebook/receipt';
import type { MemoLine, MemoRow } from '@sparebook/sync-client';
import type { SyncConfig } from '../session';
import { openShop } from '../shop';
import { printSlip } from '../printing';
import { ReceiptSlip } from './ReceiptSlip';

const newId = () => uuidv7((bytes) => crypto.getRandomValues(bytes));
const money = (v: number) => formatTaka(v, { bnDigits: true });

const typeLabel: Record<string, MessageKey> = {
  sale: 'typeSale',
  purchase: 'typePurchase',
  payment_in: 'rejPaymentIn',
  payment_out: 'rejPaymentOut',
  stock_adjustment: 'typeAdjust',
};

/** One day's memos: see what was on a memo, print it again, or cancel it if it was a mistake. */
export function Memos({ config, shopName, onBack }: { config: SyncConfig; shopName: string; onBack: () => void }) {
  const [date, setDate] = useState(bdToday);
  const [memos, setMemos] = useState<MemoRow[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [lines, setLines] = useState<MemoLine[]>([]);
  const [printing, setPrinting] = useState<ReceiptData | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { store } = await openShop(config);
    setMemos(await store.listMemos(date));
  }, [config, date]);

  useEffect(() => {
    void load();
  }, [load]);

  // The slip is drawn first, then the browser's print dialog opens on it.
  useEffect(() => {
    if (!printing) return;
    printSlip();
    setPrinting(null);
  }, [printing]);

  const toggle = useCallback(
    async (id: string) => {
      if (open === id) return setOpen(null);
      setOpen(id);
      setLines([]);
      const { store } = await openShop(config);
      setLines(await store.memoLines(id));
    },
    [open, config],
  );

  const cancelMemo = useCallback(
    async (id: string) => {
      if (busy || !window.confirm(`${t('cancelMemo')}\n\n${t('cancelMemoConfirm')}`)) return;
      setBusy(true); // a second click must not post a second cancel
      try {
        const { store, engine } = await openShop(config);
        await store.reverseDocument({ id: newId(), targetId: id, docDate: bdToday() });
        setOpen(null);
        await load();
        void engine.sync().then(load, load); // offline is fine: the cancel stays queued and goes out later
      } finally {
        setBusy(false);
      }
    },
    [busy, config, load],
  );

  return (
    <div className="page">
      <header className="bar noprint">
        <strong>{t('memoListTitle')}</strong>
        <button className="btn quiet" type="button" onClick={onBack}>{t('backToCounter')}</button>
      </header>

      <div className="daybar noprint">
        <button className="btn quiet small" type="button" aria-label={t('previousDay')} onClick={() => setDate(shiftDate(date, -1))}>‹</button>
        <input className="field date" type="date" aria-label={t('memoDate')} value={date} max={bdToday()} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <button className="btn quiet small" type="button" aria-label={t('nextDay')} disabled={date >= bdToday()} onClick={() => setDate(shiftDate(date, 1))}>›</button>
        <span className="muted">{formatDate(date)}</span>
      </div>

      <ul className="list noprint">
        {memos.length === 0 ? <li className="muted pad">{t('noMemos')}</li> : null}
        {memos.map((m) => {
          const cancelled = m.status === 'reversed';
          const slip = open === m.id ? buildMemoReceipt(shopName, m, lines) : null;
          return (
            <li key={m.id}>
              <button className="row memo-row" type="button" aria-expanded={open === m.id} onClick={() => void toggle(m.id)}>
                <span>
                  <span className={cancelled ? 'struck' : undefined}>{`${t(typeLabel[m.type] ?? 'memo')} · ${m.series}-${toBanglaDigits(String(m.number))}`}</span>
                  <small className="muted">{` · ${m.party ?? t('cashCustomer')}`}</small>
                </span>
                {cancelled ? <span className="error">{t('cancelledBadge')}</span> : <span />}
                <strong className={cancelled ? 'struck' : undefined}>{money(m.total)}</strong>
              </button>

              {open === m.id ? (
                <div className="detail">
                  {lines.map((l, i) => (
                    <div key={`${l.itemId}-${i}`} className="slip-line">
                      <span>{l.name}</span>
                      <span className="muted">{`${formatQty(Math.abs(l.qtyMilli), true)} × ${money(l.rate)}`}</span>
                      <strong>{money(l.amount)}</strong>
                    </div>
                  ))}
                  <div className="actions">
                    {slip ? <button className="btn quiet" type="button" onClick={() => setPrinting(slip)}>{t('printReceipt')}</button> : null}
                    {cancelled ? null : (
                      <button className="btn danger" type="button" disabled={busy} onClick={() => void cancelMemo(m.id)}>{t('cancelMemo')}</button>
                    )}
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {printing ? <ReceiptSlip data={printing} /> : null}
    </div>
  );
}
