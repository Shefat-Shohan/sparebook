import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  bdToday, buildPurchasePush, formatQty, formatTaka, parseQty, parseTaka, purchaseTotal, settlePayment, toBanglaDigits, uuidv7,
  type PurchaseLine,
} from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';
import { buildIndex, search } from '@sparebook/search';
import type { SyncConfig } from '../session';
import { openShop } from '../shop';
import { NewItemForm } from './NewItemForm';
import { PartyPicker, type Party } from './PartyPicker';

const newId = () => uuidv7((bytes) => crypto.getRandomValues(bytes));
const money = (v: number) => formatTaka(v, { bnDigits: true });
/** 21000 poisha as "210", 21050 as "210.5": the last buying price, prefilled in a box the shopkeeper can edit. */
const takaText = (poisha: number) => String(poisha / 100);

interface BuyItem {
  id: string;
  name: string;
  code: string | null;
  cost: number;
  stockMilli: number;
}

interface Row {
  itemId: string;
  name: string;
  qtyText: string;
  costText: string;
}

/** Record stock bought from a supplier. Stock, the buying price and what is owed all update on saving. */
export function Purchase({ config, onBack }: { config: SyncConfig; onBack: () => void }) {
  const [items, setItems] = useState<BuyItem[]>([]);
  const [suppliers, setSuppliers] = useState<Party[]>([]);
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [supplier, setSupplier] = useState<Party | null>(null);
  const [paidText, setPaidText] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [addingItem, setAddingItem] = useState(false);

  const load = useCallback(async () => {
    const { store } = await openShop(config);
    setItems((await store.listItems()).map((r) => ({ id: r.id, name: r.name, code: r.code, cost: r.cost, stockMilli: r.stockMilli })));
    setSuppliers(
      (await store.listParties()).filter((p) => p.kind === 'supplier').map((p) => ({ id: p.id, name: p.name, phone: p.phone, balance: p.balance })),
    );
  }, [config]);

  useEffect(() => {
    void load();
  }, [load]);

  const index = useMemo(() => buildIndex(items), [items]);
  const results = useMemo(() => (query.trim() ? (search(index, query, 8) as BuyItem[]) : []), [index, query]);

  const addRow = useCallback((item: BuyItem) => {
    setRows((rs) =>
      rs.some((r) => r.itemId === item.id)
        ? rs
        : [...rs, { itemId: item.id, name: item.name, qtyText: '1', costText: item.cost > 0 ? takaText(item.cost) : '' }],
    );
    setQuery('');
    setSaved(null);
  }, []);

  const patchRow = useCallback((itemId: string, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.itemId === itemId ? { ...r, ...patch } : r)));
  }, []);

  const parsed = useMemo(() => {
    const lines: PurchaseLine[] = [];
    let bad = false;
    for (const r of rows) {
      const qtyMilli = parseQty(r.qtyText);
      const cost = parseTaka(r.costText);
      if (qtyMilli === null || qtyMilli <= 0 || cost === null) bad = true;
      else lines.push({ itemId: r.itemId, qtyMilli, cost });
    }
    return { lines, bad };
  }, [rows]);

  const total = purchaseTotal(parsed.lines);
  const payment = useMemo(() => settlePayment(total, paidText, supplier !== null), [total, paidText, supplier]);
  const paymentError: MessageKey | null = payment.ok
    ? null
    : ({ paid_invalid: 'errPaid', overpaid: 'errOverpaid', party_required: 'errSupplierRequired' } as const)[payment.error];

  const canSave = rows.length > 0 && !parsed.bad && payment.ok && !busy;

  const onSave = useCallback(async () => {
    if (!canSave || !payment.ok) return;
    setBusy(true); // a second click must not record the same purchase twice
    try {
      const { store, engine } = await openShop(config);
      const number = await store.nextNumber('P');
      await store.savePurchase(
        buildPurchasePush(parsed.lines, { id: newId(), series: 'P', number, docDate: bdToday(), partyId: supplier?.id ?? null, paid: payment.paid, newId }),
      );
      setSaved(`${t('purchaseSaved')} · ${t('memo')} P-${toBanglaDigits(String(number))}`);
      setRows([]);
      setSupplier(null);
      setPaidText('');
      await load();
      void engine.sync().then(load, load);
    } finally {
      setBusy(false);
    }
  }, [canSave, payment, config, parsed.lines, supplier, load]);

  return (
    <div className="counter">
      <header className="bar">
        <strong>{t('purchaseTitle')}</strong>
        <button className="btn quiet" type="button" onClick={onBack}>{t('backToCounter')}</button>
      </header>

      <section className="pick" aria-label={t('searchItemToBuy')}>
        <input className="field" autoFocus placeholder={t('searchItemToBuy')} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) addRow(results[0]); }} />
        {results.length > 0 ? (
          <ul className="list">
            {results.map((item) => (
              <li key={item.id}>
                <button className="row" type="button" onClick={() => addRow(item)}>
                  <span>{item.name}</span>
                  <span className="muted">{`${t('stock')} ${formatQty(Math.max(0, item.stockMilli), true)}`}</span>
                  <span />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {addingItem ? (
          <NewItemForm
            initialName={query}
            onCancel={() => setAddingItem(false)}
            onSave={async (value) => {
              const { store } = await openShop(config);
              const item = { id: newId(), ...value };
              await store.saveItem(item);
              await load();
              setAddingItem(false);
              addRow({ id: item.id, name: item.name, code: item.code, cost: item.cost, stockMilli: 0 });
            }}
          />
        ) : (
          <button className="btn quiet" type="button" onClick={() => setAddingItem(true)}>{t('addItem')}</button>
        )}
      </section>

      <section className="cart" aria-label={t('purchaseTitle')}>
        <PartyPicker
          kind="supplier"
          parties={suppliers}
          selected={supplier}
          onSelect={setSupplier}
          onCreate={async (p) => {
            const { store } = await openShop(config);
            await store.saveParty({ ...p, kind: 'supplier' });
            await load();
            setSupplier({ ...p, balance: 0 });
          }}
        />

        {rows.length === 0 ? <p className="muted">{t('emptyCart')}</p> : (
          <ul className="list">
            {rows.map((r) => (
              <li key={r.itemId} className="cart-row">
                <span className="grow">{r.name}</span>
                <input className="field qty" aria-label={t('qtyLabel')} inputMode="decimal" value={r.qtyText} onChange={(e) => patchRow(r.itemId, { qtyText: e.target.value })} />
                <input className="field cost" aria-label={t('unitCostLabel')} placeholder={t('unitCostLabel')} inputMode="decimal" value={r.costText} onChange={(e) => patchRow(r.itemId, { costText: e.target.value })} />
                <button className="btn quiet small" type="button" aria-label={t('remove')} onClick={() => setRows((rs) => rs.filter((x) => x.itemId !== r.itemId))}>✕</button>
              </li>
            ))}
          </ul>
        )}
        {parsed.bad ? <p className="error" role="alert">{`${t('errQty')} / ${t('errUnitCost')}`}</p> : null}

        <div className="total"><span>{t('buyTotal')}</span><strong className="amount">{money(total)}</strong></div>

        {rows.length > 0 ? (
          <>
            <label htmlFor="paid-supplier">{t('paidToSupplier')}</label>
            <input id="paid-supplier" className="field" inputMode="decimal" placeholder={t('paidNowHint')} value={paidText} onChange={(e) => setPaidText(e.target.value)} />
            {payment.ok && payment.due > 0 ? <p className="out">{`${t('youOwe')} ${money(payment.due)}`}</p> : null}
            {paymentError ? <p className="error" role="alert">{t(paymentError)}</p> : null}
          </>
        ) : null}

        <button className="btn" type="button" disabled={!canSave} onClick={() => void onSave()}>{t('savePurchase')}</button>
        {saved ? <p className="in" role="status">{saved}</p> : null}
      </section>
    </div>
  );
}
