import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  bdToday, EXPENSE_CATEGORIES, formatDate, formatTaka, MONEY_ACCOUNTS, parseTaka, shiftDate, toBanglaDigits, uuidv7,
  type ExpenseCategory, type MoneyAccount,
} from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';
import type { CashBook } from '@sparebook/sync-client';
import { ACCOUNT_LABEL, EXPENSE_LABEL, MEMO_TYPE_LABEL } from '../moneyLabels';
import type { SyncConfig } from '../session';
import { openShop } from '../shop';

const newId = () => uuidv7((bytes) => crypto.getRandomValues(bytes));
const money = (v: number) => formatTaka(v, { bnDigits: true });

type Form = 'expense' | 'transfer' | 'adjust' | null;

/**
 * The shop's money: what each account (cash, bank, bKash, Nagad) holds, one day's movements, and the
 * three money memos that are not sales or purchases: an expense, a transfer between accounts, and money
 * added or taken out (the opening balance, or the owner putting money in or taking it).
 */
export function Money({ config, onBack }: { config: SyncConfig; onBack: () => void }) {
  const [date, setDate] = useState(bdToday);
  const [balances, setBalances] = useState<Record<MoneyAccount, number> | null>(null);
  const [book, setBook] = useState<CashBook | null>(null);
  const [form, setForm] = useState<Form>(null);

  const load = useCallback(async () => {
    const { store } = await openShop(config);
    const [b, c] = await Promise.all([store.moneyBalances(), store.cashBook(date)]);
    setBalances(b);
    setBook(c);
  }, [config, date]);

  useEffect(() => {
    void load();
  }, [load]);

  const saved = useCallback(async () => {
    setForm(null);
    await load();
    const { engine } = await openShop(config);
    void engine.sync().then(load, load);
  }, [config, load]);

  return (
    <div className="page">
      <header className="bar">
        <strong>{t('moneyTitle')}</strong>
        <button className="btn quiet" type="button" onClick={onBack}>{t('backToCounter')}</button>
      </header>

      <section aria-label={t('moneyBalances')}>
        <h2 className="section-title">{t('moneyBalances')}</h2>
        <div className="tiles">
          {MONEY_ACCOUNTS.map((a) => (
            <div key={a} className="tile">
              <span className="muted">{t(ACCOUNT_LABEL[a])}</span>
              <strong className={balances && balances[a] < 0 ? 'amount out' : 'amount'}>{balances ? money(balances[a]) : ''}</strong>
            </div>
          ))}
        </div>
      </section>

      <div className="actions">
        <button className="btn" type="button" aria-pressed={form === 'expense'} onClick={() => setForm(form === 'expense' ? null : 'expense')}>{t('addExpense')}</button>
        <button className="btn quiet" type="button" aria-pressed={form === 'transfer'} onClick={() => setForm(form === 'transfer' ? null : 'transfer')}>{t('transferMoney')}</button>
        <button className="btn quiet" type="button" aria-pressed={form === 'adjust'} onClick={() => setForm(form === 'adjust' ? null : 'adjust')}>{t('adjustMoney')}</button>
      </div>

      {form ? <MoneyForm kind={form} config={config} onSaved={saved} onCancel={() => setForm(null)} /> : null}

      <section aria-label={t('moneyDay')}>
        <h2 className="section-title">{t('moneyDay')}</h2>
        <div className="daybar">
          <button className="btn quiet small" type="button" onClick={() => setDate((d) => shiftDate(d, -1))}>{t('previousDay')}</button>
          <input className="field date" type="date" aria-label={t('memoDate')} value={date} max={bdToday()} onChange={(e) => e.target.value && setDate(e.target.value)} />
          <button className="btn quiet small" type="button" disabled={date >= bdToday()} onClick={() => setDate((d) => shiftDate(d, 1))}>{t('nextDay')}</button>
        </div>

        {book ? (
          <>
            <table className="ledger">
              <thead>
                <tr>
                  <th />
                  <th className="num">{t('statementOpening')}</th>
                  <th className="num">{t('moneyIn')}</th>
                  <th className="num">{t('moneyOut')}</th>
                  <th className="num">{t('statementClosing')}</th>
                </tr>
              </thead>
              <tbody>
                {MONEY_ACCOUNTS.map((a) => (
                  <tr key={a}>
                    <td>{t(ACCOUNT_LABEL[a])}</td>
                    <td className="num">{money(book.accounts[a].opening)}</td>
                    <td className="num in">{book.accounts[a].in ? money(book.accounts[a].in) : ''}</td>
                    <td className="num out">{book.accounts[a].out ? money(book.accounts[a].out) : ''}</td>
                    <td className="num"><strong>{money(book.accounts[a].closing)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>

            <ul className="list">
              {book.movements.length === 0 ? <li className="muted pad">{t('moneyNoMovements')}</li> : null}
              {book.movements.map((m, i) => (
                <li key={`${m.documentId}-${i}`} className="row static">
                  <span>
                    {`${t(MEMO_TYPE_LABEL[m.type] ?? 'memo')} · ${m.series}-${toBanglaDigits(String(m.number))}`}
                    <small className="muted">
                      {` · ${t(ACCOUNT_LABEL[m.account])}`}
                      {m.party ? ` · ${m.party}` : ''}
                      {m.category ? ` · ${t(EXPENSE_LABEL[m.category as ExpenseCategory] ?? 'expenseOther')}` : ''}
                      {m.note ? ` · ${m.note}` : ''}
                    </small>
                  </span>
                  <span />
                  <strong className={m.amount > 0 ? 'in' : 'out'}>{`${m.amount > 0 ? '+' : '−'}${money(Math.abs(m.amount))}`}</strong>
                </li>
              ))}
            </ul>
            <p className="muted">{formatDate(book.date, true)}</p>
          </>
        ) : null}
      </section>
    </div>
  );
}

function AccountSelect({ id, label, value, onChange }: { id: string; label: MessageKey; value: MoneyAccount; onChange: (a: MoneyAccount) => void }) {
  return (
    <>
      <label htmlFor={id}>{t(label)}</label>
      <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value as MoneyAccount)}>
        {MONEY_ACCOUNTS.map((a) => <option key={a} value={a}>{t(ACCOUNT_LABEL[a])}</option>)}
      </select>
    </>
  );
}

const FORM_TITLE: Record<Exclude<Form, null>, MessageKey> = { expense: 'addExpense', transfer: 'transferMoney', adjust: 'adjustMoney' };

function MoneyForm({ kind, config, onSaved, onCancel }: { kind: Exclude<Form, null>; config: SyncConfig; onSaved: () => void; onCancel: () => void }) {
  const [amountText, setAmountText] = useState('');
  const [account, setAccount] = useState<MoneyAccount>('cash');
  const [toAccount, setToAccount] = useState<MoneyAccount>('bank');
  const [category, setCategory] = useState<ExpenseCategory>('snacks');
  const [direction, setDirection] = useState<1 | -1>(1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const amount = parseTaka(amountText);
  const amountError = amountText.trim() !== '' && (amount === null || amount <= 0) ? t('errAmount') : null;
  const sameAccount = kind === 'transfer' && account === toAccount;
  const canSave = amount !== null && amount > 0 && !sameAccount && !busy;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setBusy(true); // a second click must not save the same memo twice
    try {
      const { store } = await openShop(config);
      const base = { id: newId(), docDate: bdToday(), note: note.trim() || null };
      if (kind === 'expense') await store.saveExpense({ ...base, amount, account, category });
      else if (kind === 'transfer') await store.saveTransfer({ ...base, amount, from: account, to: toAccount });
      else await store.saveMoneyAdjust({ ...base, amount: direction * amount, account });
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card collect" onSubmit={(e) => void onSubmit(e)}>
      <h2>{t(FORM_TITLE[kind])}</h2>
      {kind === 'adjust' ? <p className="muted">{t('adjustHint')}</p> : null}

      {kind === 'adjust' ? (
        <div className="tabs" role="group" aria-label={t('adjustMoney')}>
          <button className="btn quiet small" type="button" aria-pressed={direction === 1} onClick={() => setDirection(1)}>{t('adjustAdd')}</button>
          <button className="btn quiet small" type="button" aria-pressed={direction === -1} onClick={() => setDirection(-1)}>{t('adjustRemove')}</button>
        </div>
      ) : null}

      <label htmlFor="money-amount">{t('amountLabel')}</label>
      <input id="money-amount" className="field" inputMode="decimal" autoFocus value={amountText} onChange={(e) => setAmountText(e.target.value)} />
      {amountError ? <p className="error" role="alert">{amountError}</p> : null}

      {kind === 'expense' ? (
        <>
          <label htmlFor="money-category">{t('expenseCategory')}</label>
          <select id="money-category" className="field" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
            {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(EXPENSE_LABEL[c])}</option>)}
          </select>
        </>
      ) : null}

      <AccountSelect id="money-account" label={kind === 'transfer' ? 'fromAccount' : 'accountLabel'} value={account} onChange={setAccount} />
      {kind === 'transfer' ? <AccountSelect id="money-to" label="toAccount" value={toAccount} onChange={setToAccount} /> : null}
      {sameAccount ? <p className="error" role="alert">{t('errSameAccount')}</p> : null}

      <label htmlFor="money-note">{t('noteLabel')}</label>
      <input id="money-note" className="field" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />

      <div className="actions">
        <button className="btn" type="submit" disabled={!canSave}>{t('save')}</button>
        <button className="btn quiet" type="button" onClick={onCancel}>{t('cancel')}</button>
      </div>
    </form>
  );
}
