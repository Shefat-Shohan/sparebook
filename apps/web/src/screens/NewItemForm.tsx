import { useState, type FormEvent } from 'react';
import { validateItem, type ItemError, type ItemField } from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';

const itemErrorText: Record<string, MessageKey> = {
  name_required: 'errItemName',
  name_too_long: 'errItemNameLong',
  price_invalid: 'errPrice',
  cost_invalid: 'errPrice',
};

/** A name and a selling price are enough to start with a new item; the same rules as on the phone. */
export function NewItemForm({
  initialName, onSave, onCancel,
}: {
  initialName: string;
  onSave: (item: { name: string; code: string | null; price: number; cost: number }) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState({ name: initialName, code: '', price: '', cost: '' });
  const [errors, setErrors] = useState<Partial<Record<ItemField, ItemError>>>({});
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const result = validateItem(form);
    if (!result.ok) return setErrors(result.errors);
    setBusy(true);
    try {
      await onSave(result.value);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="customer-pick" onSubmit={(e) => void submit(e)}>
      <h2>{t('addItem')}</h2>
      <input className="field" autoFocus aria-label={t('itemName')} placeholder={t('itemName')} value={form.name} onChange={set('name')} />
      {errors.name ? <p className="error" role="alert">{t(itemErrorText[errors.name]!)}</p> : null}
      <input className="field" aria-label={t('itemCode')} placeholder={t('itemCode')} value={form.code} onChange={set('code')} />
      <input className="field" inputMode="decimal" aria-label={t('sellPrice')} placeholder={t('sellPrice')} value={form.price} onChange={set('price')} />
      {errors.price ? <p className="error" role="alert">{t(itemErrorText[errors.price]!)}</p> : null}
      <input className="field" inputMode="decimal" aria-label={t('costPrice')} placeholder={t('costPrice')} value={form.cost} onChange={set('cost')} />
      {errors.cost ? <p className="error" role="alert">{t(itemErrorText[errors.cost]!)}</p> : null}
      <button className="btn" type="submit" disabled={busy}>{t('saveAndAdd')}</button>
      <button className="btn quiet small" type="button" onClick={onCancel}>{t('cancel')}</button>
    </form>
  );
}
