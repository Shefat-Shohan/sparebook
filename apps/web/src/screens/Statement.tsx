import { useEffect, useState } from 'react';
import { formatDate, formatTaka, toBanglaDigits } from '@sparebook/domain';
import { t } from '@sparebook/i18n';
import type { PartyStatement } from '@sparebook/sync-client';
import { MEMO_TYPE_LABEL } from '../moneyLabels';
import { printSlip } from '../printing';
import type { SyncConfig } from '../session';
import { openShop } from '../shop';

const money = (v: number) => formatTaka(v, { bnDigits: true });

const TYPE = MEMO_TYPE_LABEL;

/** A balance with who owes whom: positive means the party owes the shop. */
function balanceText(v: number): string {
  if (v === 0) return money(0);
  return `${money(Math.abs(v))} ${t(v > 0 ? 'owes' : 'youOwe')}`;
}

export interface StatementParty {
  id: string;
  name: string;
  phone: string | null;
}

/**
 * Every memo with one customer or supplier, with a running balance, worked out in the browser from the
 * shop's own memos. Prints on ordinary paper to hand over or send.
 */
export function Statement({ config, shopName, party, onBack }: {
  config: SyncConfig; shopName: string; party: StatementParty; onBack: () => void;
}) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [statement, setStatement] = useState<PartyStatement | null>(null);

  useEffect(() => {
    let alive = true;
    void openShop(config)
      .then(({ store }) => store.partyStatement(party.id, { from: from || null, to: to || null }))
      .then((s) => { if (alive) setStatement(s); });
    return () => { alive = false; };
  }, [config, party.id, from, to]);

  const range = [from ? formatDate(from, true) : null, to ? formatDate(to, true) : null];

  return (
    <div className="page statement">
      <header className="bar noprint">
        <strong>{t('statementTitle')}</strong>
        <button className="btn quiet" type="button" onClick={() => printSlip('page')}>{t('statementPrint')}</button>
        <button className="btn quiet" type="button" onClick={onBack}>{t('back')}</button>
      </header>

      <div className="statement-head">
        <p className="muted">{shopName}</p>
        <h2>{party.name}</h2>
        {party.phone ? <p className="muted">{party.phone}</p> : null}
        {from || to ? (
          <p className="print-only">{`${range[0] ?? ''} ${t('statementFrom')} ${range[1] ?? ''} ${t('statementTo')}`}</p>
        ) : null}
      </div>

      <div className="daybar noprint">
        <label>
          <span>{t('statementFrom')}</span>
          <input className="field date" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          <span>{t('statementTo')}</span>
          <input className="field date" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      {statement ? (
        <table className="ledger">
          <thead>
            <tr>
              <th>{t('memoDate')}</th>
              <th>{t('statementDetail')}</th>
              <th className="num">{t('statementDebit')}</th>
              <th className="num">{t('statementCredit')}</th>
              <th className="num">{t('statementBalance')}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="carry">
              <td colSpan={4}>{t('statementOpening')}</td>
              <td className="num">{balanceText(statement.opening)}</td>
            </tr>
            {statement.rows.length === 0 ? (
              <tr><td colSpan={5} className="muted">{t('statementEmpty')}</td></tr>
            ) : null}
            {statement.rows.map((r) => (
              <tr key={r.documentId} className={r.cancelled ? 'cancelled' : undefined}>
                <td>{formatDate(r.docDate, true)}</td>
                <td>
                  {`${t(TYPE[r.type] ?? 'memo')} · ${r.series}-${toBanglaDigits(String(r.number))}`}
                  {r.cancelled ? <span className="badge">{t('cancelledBadge')}</span> : null}
                </td>
                <td className="num">{r.debit ? money(r.debit) : ''}</td>
                <td className="num">{r.credit ? money(r.credit) : ''}</td>
                <td className="num">{balanceText(r.balance)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>{t('statementTotal')}</td>
              <td className="num">{money(statement.totals.debit)}</td>
              <td className="num">{money(statement.totals.credit)}</td>
              <td />
            </tr>
            <tr className="carry">
              <td colSpan={4}>{t('statementClosing')}</td>
              <td className="num"><strong>{balanceText(statement.closing)}</strong></td>
            </tr>
          </tfoot>
        </table>
      ) : null}
      <p className="centered muted print-only">{t('receiptMadeWith')}</p>
    </div>
  );
}
