import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createAuthApi, loginFailure } from './auth';
import { createSyncEngine } from './engine';
import { createHttpApi } from './http';
import { SqlStore } from './store';
import { openNodeSqlite } from './testing/node-sqlite';

/**
 * The whole login path against a real running API. Needs SYNC_E2E_URL and SYNC_E2E_LOG, the path of
 * the API's laravel.log, where the development SMS gateway writes each code. Skipped otherwise.
 */
const url = process.env.SYNC_E2E_URL;
const logPath = process.env.SYNC_E2E_LOG;

function lastCodeFor(phone: string): string {
  const lines = readFileSync(logPath!, 'utf8').split('\n').filter((l) => l.includes('local.INFO: SMS') && l.includes(phone));
  const match = /(\d{6})/.exec(lines.at(-1)!.split('"message"')[1] ?? '');
  if (!match) throw new Error('No code in the log');
  return match[1]!;
}

describe.skipIf(!url || !logPath)('login against the real API', () => {
  const phone = '+8801755500001';
  const auth = createAuthApi(url!);

  it('signs in with a code, creates a shop, and syncs with the new device token', async () => {
    await auth.requestOtp(phone);
    const token = await auth.verifyOtp(phone, lastCodeFor(phone), 'Test phone');

    expect((await auth.me(token)).businesses).toEqual([]);
    const shop = await auth.createBusiness(token, { name: 'Login Test Shop' });
    expect(shop.role).toBe('owner');
    expect((await auth.me(token)).businesses.map((b) => b.id)).toEqual([shop.id]);

    const store = new SqlStore(openNodeSqlite());
    await store.init();
    await store.saveItem({ id: '01930000-0000-7000-8000-0000000000c1', name: 'Spark plug', price: 28000, cost: 19000 });
    const engine = createSyncEngine({ store, api: createHttpApi({ baseUrl: url!, token, businessId: shop.id }) });
    expect(await engine.sync()).toMatchObject({ pushed: 1, rejected: 0 });

    await auth.logout(token);
    await expect(auth.me(token)).rejects.toMatchObject({ status: 401 });
  });

  it('syncs a new customer, a sale with a due, and a payment, and the balance agrees', async () => {
    const owner = '+8801755500003';
    await auth.requestOtp(owner);
    const token = await auth.verifyOtp(owner, lastCodeFor(owner), 'Test phone');
    const shop = await auth.createBusiness(token, { name: 'Due Test Shop' });

    const ITEM = '01930000-0000-7000-8000-0000000000d1';
    const PARTY = '01930000-0000-7000-8000-0000000000d2';
    const store = new SqlStore(openNodeSqlite());
    await store.init();
    await store.saveItem({ id: ITEM, name: 'Clutch plate', price: 35000, cost: 20000 });
    await store.saveParty({ id: PARTY, name: 'Rahim' });
    await store.saveSale({
      table: 'sale',
      data: {
        id: '01930000-0000-7000-8000-0000000000d3', series: 'A', number: 1, party_id: PARTY, doc_date: '2026-12-14',
        discount: 0, paid: 30000, total: 87500,
        lines: [{ id: '01930000-0000-7000-8000-0000000000d4', item_id: ITEM, qty_milli: 2500, rate: 35000, discount: 0 }],
      },
    });
    await store.savePaymentIn({ id: '01930000-0000-7000-8000-0000000000d5', partyId: PARTY, amount: 20000, docDate: '2026-12-14' });

    const engine = createSyncEngine({ store, api: createHttpApi({ baseUrl: url!, token, businessId: shop.id }) });
    expect(await engine.sync()).toMatchObject({ pushed: 4, rejected: 0 });

    // a second phone that only pulls sees the same balance the first phone computed locally
    const other = new SqlStore(openNodeSqlite());
    await other.init();
    await createSyncEngine({ store: other, api: createHttpApi({ baseUrl: url!, token, businessId: shop.id }) }).sync();
    expect((await other.listParties())[0]!.balance).toBe(37500);
    expect((await store.listParties())[0]!.balance).toBe(37500);
  });

  it('syncs a purchase: a second phone sees the stock, the new cost and what is owed to the supplier', async () => {
    const owner = '+8801755500004';
    await auth.requestOtp(owner);
    const token = await auth.verifyOtp(owner, lastCodeFor(owner), 'Test phone');
    const shop = await auth.createBusiness(token, { name: 'Purchase Test Shop' });
    const api = () => createHttpApi({ baseUrl: url!, token, businessId: shop.id });

    const ITEM = '01930000-0000-7000-8000-0000000000e1';
    const SUPPLIER = '01930000-0000-7000-8000-0000000000e2';
    const store = new SqlStore(openNodeSqlite());
    await store.init();
    await store.saveItem({ id: ITEM, name: 'Brake pad', price: 60000, cost: 40000 });
    await store.saveParty({ id: SUPPLIER, name: 'Karim Traders', kind: 'supplier' });
    await store.savePurchase({
      table: 'purchase',
      data: {
        id: '01930000-0000-7000-8000-0000000000e3', series: 'P', number: 1, party_id: SUPPLIER, doc_date: '2026-12-14',
        paid: 100000, total: 210000,
        lines: [{ id: '01930000-0000-7000-8000-0000000000e4', item_id: ITEM, qty_milli: 10000, rate: 21000 }],
      },
    });
    await store.savePaymentOut({ id: '01930000-0000-7000-8000-0000000000e5', partyId: SUPPLIER, amount: 30000, docDate: '2026-12-15' });
    // a stock count finds 2 of the 10 missing
    await store.saveStockAdjustment({ id: '01930000-0000-7000-8000-0000000000e6', docDate: '2026-12-16', lines: [{ id: '01930000-0000-7000-8000-0000000000e7', itemId: ITEM, deltaMilli: -2000 }] });
    expect(await createSyncEngine({ store, api: api() }).sync()).toMatchObject({ pushed: 5, rejected: 0 });

    const other = new SqlStore(openNodeSqlite());
    await other.init();
    await createSyncEngine({ store: other, api: api() }).sync();
    expect(await other.listItems()).toEqual([
      { id: ITEM, name: 'Brake pad', code: null, price: 60000, cost: 21000, stockMilli: 8000 },
    ]);
    // phone 1 renames and re-prices the item, then hides it; phone 2 pulls it hidden, with its history intact
    await store.saveItem({ id: ITEM, name: 'Brake pad (front)', price: 65000, cost: 21000 });
    await store.setItemHidden(ITEM, true);
    expect(await createSyncEngine({ store, api: api() }).sync()).toMatchObject({ pushed: 2, rejected: 0 });
    await createSyncEngine({ store: other, api: api() }).sync();
    expect(await other.listItems()).toEqual([]);
    expect(await other.listHiddenItems()).toEqual([
      { id: ITEM, name: 'Brake pad (front)', code: null, price: 65000, cost: 21000, stockMilli: 8000 },
    ]);
    expect((await other.itemHistory(ITEM)).map((h) => h.type).sort()).toEqual(['purchase', 'stock_adjustment']);

    // owed 110000 after the purchase, then 30000 paid
    expect((await other.listParties())[0]).toMatchObject({ balance: -80000, kind: 'supplier' });
    expect((await store.listParties())[0]!.balance).toBe(-80000);
  });

  it('two phones clash: the loser can renumber a memo or discard an overpayment, and both end up consistent', async () => {
    const owner = '+8801755500005';
    await auth.requestOtp(owner);
    const token = await auth.verifyOtp(owner, lastCodeFor(owner), 'Test phone');
    const shop = await auth.createBusiness(token, { name: 'Clash Test Shop' });
    const api = () => createHttpApi({ baseUrl: url!, token, businessId: shop.id });

    const ITEM = '01930000-0000-7000-8000-0000000000f1';
    const PARTY = '01930000-0000-7000-8000-0000000000f2';
    const phoneA = new SqlStore(openNodeSqlite());
    const phoneB = new SqlStore(openNodeSqlite());
    await phoneA.init();
    await phoneB.init();
    await phoneA.saveItem({ id: ITEM, name: 'Filter', price: 10000, cost: 6000 });
    await phoneA.saveParty({ id: PARTY, name: 'Rahim' });
    await phoneA.saveSale({
      table: 'sale',
      data: { id: '01930000-0000-7000-8000-0000000000f3', series: 'A', number: 1, party_id: PARTY, doc_date: '2026-12-17', discount: 0, paid: 0, total: 10000, lines: [{ id: '01930000-0000-7000-8000-0000000000f4', item_id: ITEM, qty_milli: 1000, rate: 10000, discount: 0 }] },
    });
    const engineA = createSyncEngine({ store: phoneA, api: api() });
    const engineB = createSyncEngine({ store: phoneB, api: api() });
    await engineA.sync();
    await engineB.sync(); // phone B now knows the item, the customer and Rahim's 10000 due

    // offline from here: both phones take the next memo number (A-2) and both collect Rahim's whole due
    for (const [phone, saleId, lineId] of [[phoneA, '...f5', '...f6'], [phoneB, '...f7', '...f8']] as const) {
      await phone.saveSale({
        table: 'sale',
        data: { id: `01930000-0000-7000-8000-0000000000${saleId.slice(3)}`, series: 'A', number: 2, party_id: null, doc_date: '2026-12-17', discount: 0, paid: 10000, total: 10000, lines: [{ id: `01930000-0000-7000-8000-0000000000${lineId.slice(3)}`, item_id: ITEM, qty_milli: 1000, rate: 10000, discount: 0 }] },
      });
    }
    await phoneA.savePaymentIn({ id: '01930000-0000-7000-8000-0000000000f9', partyId: PARTY, amount: 10000, docDate: '2026-12-17' });
    await phoneB.savePaymentIn({ id: '01930000-0000-7000-8000-0000000000fa', partyId: PARTY, amount: 10000, docDate: '2026-12-17' });

    await engineA.sync();
    expect(await engineB.sync()).toMatchObject({ rejected: 2 }); // B lost both races
    // both phones used memo A-2 and receipt R-1, so the number clash is what the server reports first
    const refused = await phoneB.listRejected();
    expect(refused.map((r) => r.code)).toEqual(['duplicate_number', 'duplicate_number']);

    // B renumbers both and sends again: the sale now goes through, the payment is the real overpayment
    for (const r of refused) await phoneB.retryWithNewNumber(r.seq);
    expect(await engineB.sync()).toMatchObject({ pushed: 1, rejected: 1 });
    const [overpaid] = await phoneB.listRejected();
    expect(overpaid).toMatchObject({ code: 'overpaid', change: { table: 'payment_in' } });
    // B's screen still counts its refused payment (server 0 minus its own 10000) until the owner decides
    expect((await phoneB.listParties())[0]!.balance).toBe(-10000);

    await phoneB.discardRejected(overpaid!.seq);
    expect(await phoneB.status()).toEqual({ pending: 0, failed: 0 });
    await engineA.sync();

    // both phones agree with the server: Rahim paid once, all three sales went through (A-1 on credit, then
    // A-2 from phone A and A-3 from phone B after renumbering), and 3 pieces went out of a stock that started at 0
    for (const phone of [phoneA, phoneB]) {
      expect((await phone.listParties())[0]!.balance).toBe(0);
      expect((await phone.dailyReport('2026-12-17')).sales.count).toBe(3);
      expect((await phone.listItems())[0]!.stockMilli).toBe(-3000);
      expect(await phone.status()).toEqual({ pending: 0, failed: 0 });
    }
  });

  it('cancelling a memo reaches the other phone, and two phones cancelling the same memo end up agreeing', async () => {
    const owner = '+8801755500006';
    await auth.requestOtp(owner);
    const token = await auth.verifyOtp(owner, lastCodeFor(owner), 'Test phone');
    const shop = await auth.createBusiness(token, { name: 'Reverse Test Shop' });
    const api = () => createHttpApi({ baseUrl: url!, token, businessId: shop.id });

    const ITEM = '01930000-0000-7000-8000-000000000a01';
    const PARTY = '01930000-0000-7000-8000-000000000a02';
    const SALE = '01930000-0000-7000-8000-000000000a03';
    const phoneA = new SqlStore(openNodeSqlite());
    const phoneB = new SqlStore(openNodeSqlite());
    await phoneA.init();
    await phoneB.init();
    await phoneA.saveItem({ id: ITEM, name: 'Wiper', price: 20000, cost: 12000 });
    await phoneA.saveParty({ id: PARTY, name: 'Rahim' });
    await phoneA.savePurchase({
      table: 'purchase',
      data: { id: '01930000-0000-7000-8000-000000000a04', series: 'P', number: 1, party_id: null, doc_date: '2026-12-18', paid: 120000, total: 120000, lines: [{ id: '01930000-0000-7000-8000-000000000a05', item_id: ITEM, qty_milli: 10000, rate: 12000 }] },
    });
    await phoneA.saveSale({
      table: 'sale',
      data: { id: SALE, series: 'A', number: 1, party_id: PARTY, doc_date: '2026-12-18', discount: 0, paid: 0, total: 40000, lines: [{ id: '01930000-0000-7000-8000-000000000a06', item_id: ITEM, qty_milli: 2000, rate: 20000, discount: 0 }] },
    });
    const engineA = createSyncEngine({ store: phoneA, api: api() });
    const engineB = createSyncEngine({ store: phoneB, api: api() });
    await engineA.sync();
    await engineB.sync();
    expect((await phoneB.listParties())[0]!.balance).toBe(40000);
    expect((await phoneB.listItems())[0]!.stockMilli).toBe(8000);

    // both phones cancel the same sale while offline
    await phoneA.reverseDocument({ id: '01930000-0000-7000-8000-000000000a07', targetId: SALE, docDate: '2026-12-19' });
    await phoneB.reverseDocument({ id: '01930000-0000-7000-8000-000000000a08', targetId: SALE, docDate: '2026-12-19' });
    await engineA.sync();
    // B's cancel is refused: two ways it can fail, the number X-1 is taken, so renumber, then it is already cancelled
    expect(await engineB.sync()).toMatchObject({ rejected: 1 });
    const [clash] = await phoneB.listRejected();
    expect(clash!.code).toBe('duplicate_number');
    await phoneB.retryWithNewNumber(clash!.seq);
    expect(await engineB.sync()).toMatchObject({ rejected: 1 });
    const [again] = await phoneB.listRejected();
    expect(again!.code).toBe('already_reversed');
    await phoneB.discardRejected(again!.seq);
    await engineA.sync();

    // both phones now agree with the server: the sale is cancelled once, stock and Rahim's due are back
    for (const phone of [phoneA, phoneB]) {
      expect((await phone.listParties())[0]!.balance).toBe(0);
      expect((await phone.listItems())[0]!.stockMilli).toBe(10000);
      expect((await phone.listMemos('2026-12-18')).find((m) => m.id === SALE)!.status).toBe('reversed');
      expect((await phone.dailyReport('2026-12-18')).sales.count).toBe(0);
      expect(await phone.status()).toEqual({ pending: 0, failed: 0 });
    }
  });

  it('a lost phone is signed out from another phone and its token stops working', async () => {
    const owner = '+8801755500007';
    await auth.requestOtp(owner);
    const lost = await auth.verifyOtp(owner, lastCodeFor(owner), 'Lost phone');
    await auth.requestOtp(owner);
    const mine = await auth.verifyOtp(owner, lastCodeFor(owner), 'Shop phone');

    const devices = await auth.listDevices(mine);
    expect(devices.map((d) => d.name).sort()).toEqual(['Lost phone', 'Shop phone']);
    expect(devices.find((d) => d.current)!.name).toBe('Shop phone');

    await auth.revokeDevice(mine, devices.find((d) => d.name === 'Lost phone')!.id);

    await expect(auth.me(lost)).rejects.toMatchObject({ status: 401 });
    await expect(auth.me(mine)).resolves.toMatchObject({ user: { phone_e164: owner } });
    expect((await auth.listDevices(mine)).map((d) => d.name)).toEqual(['Shop phone']);
  });

  it('maps failures to codes the screens can show', async () => {
    const other = '+8801755500002';
    await auth.requestOtp(other);
    const wrong = lastCodeFor(other) === '000000' ? '111111' : '000000';

    await expect(auth.verifyOtp(other, wrong, 'x').catch((e) => { throw loginFailure(e); })).rejects.toBe('wrong_code');
    await expect(auth.requestOtp('123').catch((e) => { throw loginFailure(e); })).rejects.toBe('invalid_phone');
    await expect(createAuthApi('http://127.0.0.1:9').requestOtp(other).catch((e) => { throw loginFailure(e); })).rejects.toBe('network');
  });
});
