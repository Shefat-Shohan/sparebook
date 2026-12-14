import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { bdToday, formatTaka, MONEY_ACCOUNTS, settleCollection, uuidv7, type MoneyAccount } from '@sparebook/domain';
import { t } from '@sparebook/i18n';
import { buildPaymentReceipt, type ReceiptData } from '@sparebook/receipt';
import { ACCOUNT_LABEL } from '../moneyLabels';
import type { OpenBillRow } from '@sparebook/sync-client';
import type { SyncConfig } from '../session';
import { openShop } from '../shop';
import { printSlip } from '../printing';
import { BillPicker, chosenAllocations } from './BillPicker';
import { ReceiptSlip } from './ReceiptSlip';
import { Statement, type StatementParty } from './Statement';

const newId = () => uuidv7((bytes) => crypto.getRandomValues(bytes));
const money = (v: number) => formatTaka(v, { bnDigits: true });
const nowTime = () => new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(11, 16);

/** 'in' is money a customer owes the shop; 'out' is money the shop owes a supplier. */
type Mode = 'in' | 'out';

interface Debtor {
  id: string;
  name: string;
  phone: string | null;
  /** What is owed, always positive, in whichever direction the mode says. */
  owed: number;
}

/**
 * Who owes the shop and who the shop owes, and settling either. Works offline like a sale: saved here
 * first, sent later.
 */
export function Dues({ config, shopName, onBack }: { config: SyncConfig; shopName: string; onBack: () => void }) {
  const [mode, setMode] = useState<Mode>('in');
  const [debtors, setDebtors] = useState<Debtor[]>([]);
  const [filter, setFilter] = useState('');
  const [chosen, setChosen] = useState<Debtor | null>(null);
  const [text, setText] = useState('');
  const [via, setVia] = useState<MoneyAccount>('cash');
  const [bills, setBills] = useState<OpenBillRow[]>([]);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState<ReceiptData | null>(null);
  const [statementFor, setStatementFor] = useState<StatementParty | null>(null);
  const paying = mode === 'out';

  const load = useCallback(async () => {
    const { store } = await openShop(config);
    const parties = await store.listParties();
    setDebtors(
      parties
        .filter((p) => (paying ? p.kind === 'supplier' && p.balance < 0 : p.kind === 'customer' && p.balance > 0))
        .map((p) => ({ id: p.id, name: p.name, phone: p.phone, owed: Math.abs(p.balance) }))
        .sort((a, b) => b.owed - a.owed),
    );
  }, [config, paying]);

  useEffect(() => {
    void load();
  }, [load]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setChosen(null);
    setText('');
    setSlip(null);
    setFilter('');
  };

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return debtors.filter((d) => !f || d.name.toLowerCase().includes(f) || (d.phone ?? '').includes(f));
  }, [debtors, filter]);
  const totalOwed = debtors.reduce((sum, d) => sum + d.owed, 0);

  useEffect(() => {
    setTicked(new Set());
    if (!chosen) return setBills([]);
    let alive = true;
    void openShop(config)
      .then(({ store }) => store.openBills(chosen.id, paying ? 'purchase' : 'sale'))
      .then((b) => { if (alive) setBills(b); });
    return () => { alive = false; };
  }, [chosen, config, paying]);

  const toggleBill = (id: string) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const result = chosen ? settleCollection(chosen.owed, text) : null;
  const error =
    result && !result.ok && text.trim() !== ''
      ? t(result.error === 'exceeds_due' ? (paying ? 'errPayExceeds' : 'errCollectExceeds') : 'errPaid')
      : null;

  const onSave = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!chosen || !result?.ok || busy) return;
      setBusy(true); // a second click must not record the same payment twice
      try {
        const { store, engine } = await openShop(config);
        const docDate = bdToday();
        const payment = {
          id: newId(), partyId: chosen.id, amount: result.amount, docDate, account: via, newId,
          allocations: chosenAllocations(bills, ticked),
        };
        const number = await (paying ? store.savePaymentOut(payment) : store.savePaymentIn(payment));
        // the slip shows the balance the browser now holds for this party, so it matches the saved memo
        const balanceAfter = (await store.listParties()).find((p) => p.id === chosen.id)?.balance ?? 0;
        setSlip(
          buildPaymentReceipt({
            shopName, kind: mode, series: paying ? 'S' : 'R', number, docDate, time: nowTime(),
            partyName: chosen.name, amount: result.amount, balanceAfter,
          }),
        );
        setChosen(null);
        setText('');
        await load();
        void engine.sync().then(load, load);
      } finally {
        setBusy(false);
      }
    },
    [chosen, result, busy, config, shopName, load, mode, paying, via, bills, ticked],
  );

  if (statementFor) {
    return <Statement config={config} shopName={shopName} party={statementFor} onBack={() => setStatementFor(null)} />;
  }

  return (
    <div className="page">
      <header className="bar noprint">
        <strong>{t('duesTitle')}</strong>
        <button className="btn quiet" type="button" onClick={onBack}>{t('backToCounter')}</button>
      </header>

      <div className="tabs noprint" role="group" aria-label={t('duesTitle')}>
        <button className="btn quiet small" type="button" aria-pressed={!paying} onClick={() => switchMode('in')}>{t('duesCustomers')}</button>
        <button className="btn quiet small" type="button" aria-pressed={paying} onClick={() => switchMode('out')}>{t('duesSuppliers')}</button>
      </div>

      {slip ? (
        <div className="saved noprint">
          <p className="in" role="status">{`${t(paying ? 'saved' : 'collected')} · ${t('memo')} ${slip.memo}`}</p>
          <button className="btn quiet" type="button" onClick={() => printSlip()}>{t('printReceipt')}</button>
          <button className="btn quiet" type="button" onClick={() => setSlip(null)}>{t('receiptDone')}</button>
        </div>
      ) : null}

      {chosen ? (
        <form className="card collect noprint" onSubmit={(e) => void onSave(e)}>
          <h2>{t(paying ? 'payOutTitle' : 'collectTitle')}</h2>
          <p><strong>{chosen.name}</strong></p>
          <p className="out">{`${t(paying ? 'youOwe' : 'owes')} ${money(chosen.owed)}`}</p>
          <label htmlFor="collect-amount">{t(paying ? 'payOutAmount' : 'collectAmount')}</label>
          <input
            id="collect-amount"
            className="field"
            inputMode="decimal"
            autoFocus
            placeholder={t(paying ? 'payOutAmountHint' : 'collectAmountHint')}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {error ? <p className="error" role="alert">{error}</p> : null}
          <label htmlFor="collect-via">{t('payVia')}</label>
          <select id="collect-via" className="field" value={via} onChange={(e) => setVia(e.target.value as MoneyAccount)}>
            {MONEY_ACCOUNTS.map((a) => <option key={a} value={a}>{t(ACCOUNT_LABEL[a])}</option>)}
          </select>
          <BillPicker bills={bills} amount={result?.ok ? result.amount : chosen.owed} ticked={ticked} onToggle={toggleBill} />
          {result?.ok ? <p className="muted">{`${t(paying ? 'youOwe' : 'dueAmount')} ${money(chosen.owed - result.amount)}`}</p> : null}
          <div className="actions">
            <button className="btn" type="submit" disabled={!result?.ok || busy}>{t(paying ? 'payOutSave' : 'collectSave')}</button>
            <button className="btn quiet" type="button" onClick={() => { setChosen(null); setText(''); }}>{t('cancel')}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="total noprint">
            <span>{t(paying ? 'duesTotalSuppliers' : 'totalDue')}</span>
            <strong className="amount out">{money(totalOwed)}</strong>
          </div>
          <input className="field noprint" placeholder={t('searchCustomer')} value={filter} onChange={(e) => setFilter(e.target.value)} />
          <ul className="list noprint">
            {shown.length === 0 ? <li className="muted pad">{t(paying ? 'noPayables' : 'noDues')}</li> : null}
            {shown.map((d) => (
              <li key={d.id} className="split">
                <button className="row" type="button" onClick={() => { setChosen(d); setSlip(null); }}>
                  <span>
                    {d.name}
                    {d.phone ? <small className="muted">{` · ${d.phone}`}</small> : null}
                  </span>
                  <strong className="out">{money(d.owed)}</strong>
                  <span className="muted">{t(paying ? 'payOut' : 'collect')}</span>
                </button>
                <button className="btn quiet small" type="button" onClick={() => setStatementFor(d)}>{t('statementLink')}</button>
              </li>
            ))}
          </ul>
        </>
      )}

      {slip ? <ReceiptSlip data={slip} /> : null}
    </div>
  );
}
