import { useMemo, useState, type FormEvent } from 'react';
import { formatTaka, normalizePhone, uuidv7 } from '@sparebook/domain';
import { t } from '@sparebook/i18n';

const newId = () => uuidv7((bytes) => crypto.getRandomValues(bytes));
const money = (v: number) => formatTaka(v, { bnDigits: true });

export interface Party {
  id: string;
  name: string;
  phone: string | null;
  /** Positive: they owe the shop. Negative: the shop owes them. */
  balance: number;
}

/**
 * Pick the customer on a sale, or the supplier on a purchase, or make a new one. Leaving it empty means a cash
 * deal with nobody. The same box serves both; only the words and the side of the balance shown differ.
 */
export function PartyPicker({
  kind, parties, selected, onSelect, onCreate,
}: {
  kind: 'customer' | 'supplier';
  parties: Party[];
  selected: Party | null;
  onSelect: (party: Party | null) => void;
  onCreate: (party: { id: string; name: string; phone: string | null }) => Promise<void>;
}) {
  const supplier = kind === 'supplier';
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return parties.filter((p) => !f || p.name.toLowerCase().includes(f) || (p.phone ?? '').includes(f)).slice(0, 6);
  }, [parties, filter]);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreate({ id: newId(), name: name.trim(), phone: phone.trim() ? normalizePhone(phone) : null });
    setOpen(false); setCreating(false); setName(''); setPhone('');
  }

  const cash = t(supplier ? 'cashSupplier' : 'cashCustomer');

  if (!open) {
    return (
      <div className="customer">
        <span>{t(supplier ? 'supplier' : 'customer')}: <strong>{selected ? selected.name : cash}</strong></span>
        <button className="btn quiet small" type="button" onClick={() => setOpen(true)}>{t(supplier ? 'chooseSupplier' : 'chooseCustomer')}</button>
        {selected ? <button className="btn quiet small" type="button" onClick={() => onSelect(null)}>{cash}</button> : null}
      </div>
    );
  }

  return (
    <div className="customer-pick">
      <input className="field" autoFocus placeholder={t('searchCustomer')} value={filter} onChange={(e) => setFilter(e.target.value)} />
      <ul className="list">
        {shown.map((p) => (
          <li key={p.id}>
            <button className="row" type="button" onClick={() => { onSelect(p); setOpen(false); }}>
              <span>{p.name}</span>
              {!supplier && p.balance > 0 ? <span className="out">{`${t('owes')} ${money(p.balance)}`}</span> : null}
              {supplier && p.balance < 0 ? <span className="out">{`${t('youOwe')} ${money(-p.balance)}`}</span> : null}
              {(!supplier && p.balance <= 0) || (supplier && p.balance >= 0) ? <span /> : null}
            </button>
          </li>
        ))}
      </ul>
      {creating ? (
        <form onSubmit={(e) => void create(e)}>
          <input className="field" placeholder={t(supplier ? 'supplierName' : 'customerName')} value={name} onChange={(e) => setName(e.target.value)} />
          <input className="field" inputMode="tel" placeholder={t('customerPhone')} value={phone} onChange={(e) => setPhone(e.target.value)} />
          <button className="btn" type="submit" disabled={!name.trim()}>{t('create')}</button>
        </form>
      ) : (
        <button className="btn quiet small" type="button" onClick={() => setCreating(true)}>{t(supplier ? 'newSupplier' : 'newCustomer')}</button>
      )}
      <button className="btn quiet small" type="button" onClick={() => setOpen(false)}>{t('cancel')}</button>
    </div>
  );
}
