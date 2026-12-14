import { useCallback, useEffect, useState } from 'react';
import { t } from '@sparebook/i18n';
import { ApiError, type ShopSummary } from '@sparebook/sync-client';
import { Counter } from './screens/Counter';
import { Dues } from './screens/Dues';
import { Memos } from './screens/Memos';
import { Money } from './screens/Money';
import { Purchase } from './screens/Purchase';
import { SignIn } from './screens/SignIn';
import { API_URL, authApi, readStored, writeStored } from './session';
import { closeShops } from './shop';

export function App() {
  const [stored, setStored] = useState(readStored);
  const [shops, setShops] = useState<ShopSummary[]>([]);
  const [view, setView] = useState<'counter' | 'memos' | 'dues' | 'purchase' | 'money'>('counter');

  const reset = useCallback(() => {
    writeStored({ token: null, businessId: null });
    closeShops();
    setStored({ token: null, businessId: null });
    setShops([]);
    setView('counter');
  }, []);

  const signOut = useCallback(() => {
    if (stored.token) void authApi.logout(stored.token).catch(() => undefined); // offline still clears this browser
    reset();
  }, [stored.token, reset]);

  // After a reload only the token is remembered, so ask the server for the shop names again.
  const token = stored.token;
  useEffect(() => {
    if (!token) return;
    let alive = true;
    authApi.me(token).then(
      (me) => alive && setShops(me.businesses),
      (e) => {
        if (e instanceof ApiError && e.status === 401) reset(); // signed out elsewhere
      },
    );
    return () => {
      alive = false;
    };
  }, [token, reset]);

  if (!stored.token || !stored.businessId) {
    return (
      <SignIn
        onDone={(token, businessId, list) => {
          writeStored({ token, businessId });
          setShops(list);
          setStored({ token, businessId });
        }}
      />
    );
  }

  const shopName = shops.find((s) => s.id === stored.businessId)?.name ?? t('appName');
  const config = { baseUrl: API_URL, token: stored.token, businessId: stored.businessId };
  const back = () => setView('counter');
  if (view === 'memos') return <Memos config={config} shopName={shopName} onBack={back} />;
  if (view === 'dues') return <Dues config={config} shopName={shopName} onBack={back} />;
  if (view === 'purchase') return <Purchase config={config} onBack={back} />;
  if (view === 'money') return <Money config={config} onBack={back} />;
  return (
    <Counter
      config={config}
      shopName={shopName}
      onTokenRejected={reset}
      onSignOut={signOut}
      onOpenMemos={() => setView('memos')}
      onOpenDues={() => setView('dues')}
      onOpenPurchase={() => setView('purchase')}
      onOpenMoney={() => setView('money')}
    />
  );
}
