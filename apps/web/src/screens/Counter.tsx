import { useCallback, useMemo, useRef, useState } from 'react';
import {
  addItem, bdToday, buildSalePush, cartTotals, emptyCart, formatQty, formatTaka, lineTotal, parseQty,
  removeItem, setQty, settlePayment, toBanglaDigits, uuidv7, type Cart, type CartLine,
} from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';
import { buildReceipt, type ReceiptData } from '@sparebook/receipt';
import { buildIndex, search } from '@sparebook/search';
import { useShop, type CounterItem, type Customer } from '../useShop';
import { NewItemForm } from './NewItemForm';
import { PartyPicker } from './PartyPicker';
import { printSlip } from '../printing';
import { PaperPicker } from './PaperPicker';
import { ReceiptSlip } from './ReceiptSlip';
import type { SyncConfig } from '../session';

const newId = () => uuidv7((bytes) => crypto.getRandomValues(bytes));
const money = (v: number) => formatTaka(v, { bnDigits: true });
const nowTime = () => new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(11, 16);

interface Props {
  config: SyncConfig;
  shopName: string;
  onTokenRejected: () => void;
  onSignOut: () => void;
  onOpenMemos: () => void;
  onOpenDues: () => void;
  onOpenPurchase: () => void;
  onOpenMoney: () => void;
}

export function Counter({ config, shopName, onTokenRejected, onSignOut, onOpenMemos, onOpenDues, onOpenPurchase, onOpenMoney }: Props) {
  const { items, customers, ready, status, syncState, saveSale, addCustomer, addNewItem } = useShop(config, onTokenRejected);
  const [addingItem, setAddingItem] = useState(false);
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<Cart>(emptyCart);
  const [party, setParty] = useState<Customer | null>(null);
  const [paidText, setPaidText] = useState('');
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [saving, setSaving] = useState(false);
  const searchBox = useRef<HTMLInputElement>(null);

  const index = useMemo(() => buildIndex(items), [items]);
  const results = useMemo(() => (query.trim() ? (search(index, query, 20) as CounterItem[]) : items.slice(0, 8)), [index, items, query]);
  const { total } = cartTotals(cart);
  const payment = useMemo(() => settlePayment(total, paidText, party !== null), [total, paidText, party]);
  const paymentError: MessageKey | null = payment.ok
    ? null
    : ({ paid_invalid: 'errPaid', overpaid: 'errOverpaid', party_required: 'errPartyRequired' } as const)[payment.error];

  const onAdd = useCallback((item: CounterItem) => {
    setCart((c) => addItem(c, { id: item.id, name: item.name, rate: item.rate }));
    setQuery('');
    setReceipt(null);
    searchBox.current?.focus();
  }, []);

  const onSave = useCallback(async () => {
    if (!payment.ok || cart.lines.length === 0 || saving) return;
    setSaving(true); // a second click must not save the same memo twice
    const sale = cart;
    const customer = party;
    const { paid } = payment;
    try {
      const number = await saveSale((n) =>
        buildSalePush(sale, { id: newId(), series: 'A', number: n, docDate: bdToday(), newId, partyId: customer?.id ?? null, paid }),
      );
      setReceipt(
        buildReceipt({
          shopName, series: 'A', number, docDate: bdToday(), time: nowTime(),
          lines: sale.lines, discount: sale.discount, paid, partyName: customer?.name ?? null, previousDue: customer?.balance ?? 0,
        }),
      );
      setCart(emptyCart);
      setParty(null);
      setPaidText('');
      searchBox.current?.focus();
    } finally {
      setSaving(false);
    }
  }, [payment, cart, party, saving, saveSale, shopName]);

  const pending = status.pending > 0 ? `${t('syncPending')} ${toBanglaDigits(String(status.pending))}` : t('syncDone');
  const syncText = syncState === 'error' ? `${t('syncProblem')} · ${pending}` : pending;

  return (
    <div className="counter">
      <header className="bar">
        <strong>{shopName}</strong>
        <span className={syncState === 'error' ? 'error' : 'muted'} role="status">{syncText}</span>
        <button className="btn quiet" type="button" onClick={onOpenPurchase}>{t('purchaseTitle')}</button>
        <button className="btn quiet" type="button" onClick={onOpenDues}>{t('duesTitle')}</button>
        <button className="btn quiet" type="button" onClick={onOpenMemos}>{t('memoListTitle')}</button>
        <button className="btn quiet" type="button" onClick={onOpenMoney}>{t('moneyTitle')}</button>
        <button
          className="btn quiet"
          type="button"
          onClick={() => {
            if (status.pending > 0 && !window.confirm(t('logoutWarning'))) return;
            onSignOut();
          }}
        >
          {t('logout')}
        </button>
      </header>

      <section className="pick" aria-label={t('searchPlaceholder')}>
        <input
          ref={searchBox}
          className="field"
          autoFocus
          placeholder={t('searchPlaceholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results[0]) onAdd(results[0]); // type a code, press Enter, next
          }}
        />
        {!ready ? null : results.length === 0 ? <p className="muted">{t('noResults')}</p> : (
          <ul className="list">
            {results.map((item) => (
              <li key={item.id}>
                <button className="row" type="button" onClick={() => onAdd(item)}>
                  <span>
                    {item.name}
                    {item.code ? <small className="muted">{` · ${item.code}`}</small> : null}
                  </span>
                  <span className={item.stockMilli !== undefined && item.stockMilli <= 0 ? 'out' : 'muted'}>
                    {item.stockMilli !== undefined ? `${t('stock')} ${formatQty(item.stockMilli, true)}` : ''}
                  </span>
                  <strong>{money(item.rate)}</strong>
                </button>
              </li>
            ))}
          </ul>
        )}

        {addingItem ? (
          <NewItemForm
            initialName={query}
            onCancel={() => setAddingItem(false)}
            onSave={async (value) => {
              const item = { id: newId(), ...value };
              await addNewItem(item);
              setAddingItem(false);
              onAdd({ id: item.id, name: item.name, code: item.code, rate: item.price, stockMilli: 0 });
            }}
          />
        ) : (
          <button className="btn quiet" type="button" disabled={!ready} onClick={() => setAddingItem(true)}>{t('addItem')}</button>
        )}
      </section>

      <section className="cart" aria-label={t('newMemo')}>
        {cart.lines.length === 0 ? <p className="muted">{t('emptyCart')}</p> : (
          <ul className="list">
            {cart.lines.map((line) => (
              <CartRow key={line.itemId} line={line} onQty={(q) => setCart((c) => setQty(c, line.itemId, q))} onRemove={() => setCart((c) => removeItem(c, line.itemId))} />
            ))}
          </ul>
        )}

        <div className="total"><span>{t('total')}</span><strong className="amount">{money(total)}</strong></div>

        <PartyPicker kind="customer" parties={customers} selected={party} onSelect={setParty} onCreate={async (c) => { await addCustomer(c); setParty({ ...c, balance: 0 }); }} />

        <label htmlFor="paid">{t('paidNow')}</label>
        <input id="paid" className="field" inputMode="decimal" placeholder={t('paidNowHint')} value={paidText} onChange={(e) => setPaidText(e.target.value)} />
        {payment.ok && payment.due > 0 ? <p className="out">{`${t('dueAmount')} ${money(payment.due)}`}</p> : null}
        {paymentError && cart.lines.length > 0 ? <p className="error" role="alert">{t(paymentError)}</p> : null}

        <button className="btn" type="button" disabled={!ready || cart.lines.length === 0 || !payment.ok || saving} onClick={() => void onSave()}>
          {t('save')}
        </button>

        {receipt ? (
          <div className="saved">
            <p className="in" role="status">{`${t('saved')} · ${t('memo')} ${receipt.memo}`}</p>
            <PaperPicker />
            <button className="btn quiet" type="button" onClick={() => printSlip()}>{t('printReceipt')}</button>
          </div>
        ) : null}
      </section>

      {receipt ? <ReceiptSlip data={receipt} /> : null}
    </div>
  );
}

function CartRow({ line, onQty, onRemove }: { line: CartLine; onQty: (qtyMilli: number) => void; onRemove: () => void }) {
  const [text, setText] = useState(() => formatQty(line.qtyMilli, false));
  const step = (delta: number) => {
    const next = Math.max(1000, line.qtyMilli + delta);
    onQty(next);
    setText(formatQty(next, false));
  };
  return (
    <li className="cart-row">
      <span className="grow">{line.name}</span>
      <button className="btn quiet small" type="button" aria-label={t('decrease')} onClick={() => step(-1000)}>−</button>
      <input
        className="field qty"
        aria-label={t('qtyLabel')}
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const q = parseQty(e.target.value);
          if (q !== null && q > 0) onQty(q);
        }}
      />
      <button className="btn quiet small" type="button" aria-label={t('increase')} onClick={() => step(1000)}>+</button>
      <strong>{money(lineTotal(line))}</strong>
      <button className="btn quiet small" type="button" aria-label={t('remove')} onClick={onRemove}>✕</button>
    </li>
  );
}
