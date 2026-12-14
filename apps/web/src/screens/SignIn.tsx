import { useState, type FormEvent } from 'react';
import { normalizePhone } from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';
import { loginFailure, type LoginFailure, type ShopSummary } from '@sparebook/sync-client';
import { authApi, DEVICE_NAME } from '../session';

const failureText: Record<LoginFailure, MessageKey> = {
  invalid_phone: 'errInvalidPhone',
  too_many_requests: 'errTooMany',
  wrong_code: 'errWrongCode',
  network: 'errNetwork',
  unknown: 'errUnknown',
};

type Step = { name: 'phone' } | { name: 'code'; phone: string } | { name: 'shop'; token: string; shops: ShopSummary[] };

/** Sign in with a code sent by SMS, then pick or open a shop. */
export function SignIn({ onDone }: { onDone: (token: string, businessId: string, shops: ShopSummary[]) => void }) {
  const [step, setStep] = useState<Step>({ name: 'phone' });
  const [text, setText] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(failureText[loginFailure(e)]);
    } finally {
      setBusy(false);
    }
  }

  const onPhone = (e: FormEvent) => {
    e.preventDefault();
    const phone = normalizePhone(text);
    if (!phone) return setError('errInvalidPhone');
    void run(async () => {
      await authApi.requestOtp(phone);
      setStep({ name: 'code', phone });
      setText('');
    });
  };

  const onCode = (e: FormEvent, phone: string) => {
    e.preventDefault();
    void run(async () => {
      const token = await authApi.verifyOtp(phone, text.trim(), DEVICE_NAME);
      const { businesses } = await authApi.me(token);
      const only = businesses.length === 1 ? businesses[0] : undefined;
      if (only) return onDone(token, only.id, businesses);
      setStep({ name: 'shop', token, shops: businesses });
      setText('');
    });
  };

  const onCreate = (e: FormEvent, token: string) => {
    e.preventDefault();
    if (!text.trim()) return;
    void run(async () => {
      const shop = await authApi.createBusiness(token, { name: text.trim() });
      onDone(token, shop.id, [shop]);
    });
  };

  return (
    <main className="card narrow">
      <h1>{t('appName')}</h1>

      {step.name === 'phone' ? (
        <form onSubmit={onPhone}>
          <h2>{t('loginTitle')}</h2>
          <label htmlFor="phone">{t('phoneLabel')}</label>
          <input id="phone" className="field" inputMode="tel" autoComplete="tel" autoFocus placeholder={t('phonePlaceholder')} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn" type="submit" disabled={busy}>{t('sendCode')}</button>
        </form>
      ) : null}

      {step.name === 'code' ? (
        <form onSubmit={(e) => onCode(e, step.phone)}>
          <h2>{step.phone}</h2>
          <label htmlFor="code">{t('codeLabel')}</label>
          <input id="code" className="field" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn" type="submit" disabled={busy || text.trim().length !== 6}>{t('verify')}</button>
          <button className="btn quiet" type="button" onClick={() => { setStep({ name: 'phone' }); setText(''); setError(null); }}>{t('changeNumber')}</button>
        </form>
      ) : null}

      {step.name === 'shop' ? (
        <div>
          {step.shops.length > 0 ? (
            <>
              <h2>{t('pickShop')}</h2>
              {step.shops.map((s) => (
                <button key={s.id} className="btn quiet block" type="button" onClick={() => onDone(step.token, s.id, step.shops)}>{s.name}</button>
              ))}
            </>
          ) : null}
          <form onSubmit={(e) => onCreate(e, step.token)}>
            <h2>{t('createShopTitle')}</h2>
            <label htmlFor="shop">{t('shopName')}</label>
            <input id="shop" className="field" autoFocus value={text} onChange={(e) => setText(e.target.value)} />
            <button className="btn" type="submit" disabled={busy || !text.trim()}>{t('create')}</button>
          </form>
        </div>
      ) : null}

      {error ? <p className="error" role="alert">{t(error)}</p> : null}
    </main>
  );
}
