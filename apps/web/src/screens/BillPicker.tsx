import { formatDate, formatTaka, planAllocation, toBanglaDigits, type Allocation } from '@sparebook/domain';
import { t } from '@sparebook/i18n';
import type { OpenBillRow } from '@sparebook/sync-client';

const money = (v: number) => formatTaka(v, { bnDigits: true });

/** The bills the shopkeeper ticked, oldest first, each asking for all it still owes. */
export function chosenAllocations(bills: OpenBillRow[], ticked: Set<string>): Allocation[] {
  return bills.filter((b) => ticked.has(b.id)).map((b) => ({ billId: b.id, amount: b.open }));
}

/**
 * A party's open bills, with what a payment of `amount` will settle on each. Ticking bills settles them first;
 * with nothing ticked the oldest bills are settled first.
 */
export function BillPicker({ bills, amount, ticked, onToggle }: {
  bills: OpenBillRow[]; amount: number; ticked: Set<string>; onToggle: (id: string) => void;
}) {
  if (bills.length === 0) return null;
  const plan = planAllocation(bills, amount, chosenAllocations(bills, ticked));
  const settles = new Map(plan.map((a) => [a.billId, a.amount]));
  return (
    <fieldset className="bills">
      <legend>{t('billsTitle')}</legend>
      <p className="muted">{t('billsHint')}</p>
      <ul className="list">
        {bills.map((b) => (
          <li key={b.id}>
            <label className="row bill">
              <input type="checkbox" checked={ticked.has(b.id)} onChange={() => onToggle(b.id)} />
              <span>
                {`${t('memo')} ${b.series}-${toBanglaDigits(String(b.number))}`}
                <small className="muted">{` · ${formatDate(b.docDate, true)} · ${t('billOpen')} ${money(b.open)}`}</small>
              </span>
              <strong className="in">{settles.get(b.id) ? `${t('willSettle')} ${money(settles.get(b.id)!)}` : ''}</strong>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
