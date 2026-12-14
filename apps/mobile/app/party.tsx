import { getRandomValues } from 'expo-crypto';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatTaka, normalizePhone, toBanglaDigits, uuidv7 } from '@sparebook/domain';
import { t } from '@sparebook/i18n';
import { useSession } from '../src/session/SessionProvider';
import { openShop } from '../src/shopDb';
import { colors, space } from '../src/theme';

interface PartyRow {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
  kind: string;
}

/** Choose who the memo is for, or add a new customer. Returns to the sale with the choice. */
export default function Party() {
  const router = useRouter();
  const { config } = useSession();
  // Opened from the purchase screen, it picks a supplier and returns there; otherwise it picks a customer for the sale.
  const { for: target } = useLocalSearchParams<{ for?: string }>();
  const buying = target === 'purchase';
  const returnPath = buying ? '/purchase' : '/';
  const [parties, setParties] = useState<PartyRow[]>([]);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneBad, setPhoneBad] = useState(false);

  // Reload on every focus, so coming back from collecting money shows the lower due.
  useFocusEffect(
    useCallback(() => {
      if (!config) return;
      void openShop(config).then(({ store }) => store.listParties()).then(setParties);
    }, [config]),
  );

  const shown = useMemo(() => {
    // Suppliers and customers are kept apart so a sale never offers a supplier and a purchase never offers a customer.
    const kind = parties.filter((p) => (p.kind === 'supplier') === buying);
    const q = query.trim().toLowerCase();
    if (!q) return kind;
    const digits = q.replace(/\D/g, '');
    return kind.filter((p) => p.name.toLowerCase().includes(q) || (digits.length > 2 && (p.phone ?? '').includes(digits)));
  }, [parties, query, buying]);

  const pick = useCallback(
    (p: PartyRow | null) => {
      router.navigate({ pathname: returnPath, params: { partyId: p?.id ?? '', partyName: p?.name ?? '', partyBalance: String(p?.balance ?? 0) } });
    },
    [router, returnPath],
  );

  const onCreate = useCallback(async () => {
    if (!config || !name.trim()) return;
    const normalized = phone.trim() ? normalizePhone(phone) : null;
    if (phone.trim() && !normalized) return setPhoneBad(true);
    const id = uuidv7(getRandomValues);
    const { store } = await openShop(config);
    await store.saveParty({ id, name: name.trim().replace(/\s+/g, ' '), phone: normalized, kind: buying ? 'supplier' : 'customer' });
    pick({ id, name: name.trim(), phone: normalized, balance: 0, kind: buying ? 'supplier' : 'customer' });
  }, [config, name, phone, pick, buying]);

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>
        {adding ? t(buying ? 'newSupplier' : 'newCustomer') : t(buying ? 'chooseSupplier' : 'chooseCustomer')}
      </Text>

      {adding ? (
        <View style={styles.form}>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder={t(buying ? 'supplierName' : 'customerName')} placeholderTextColor={colors.muted} autoFocus maxLength={255} />
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={(v) => { setPhone(v); setPhoneBad(false); }}
            placeholder={t('customerPhone')}
            placeholderTextColor={colors.muted}
            keyboardType="phone-pad"
          />
          {phoneBad ? <Text style={styles.error}>{t('errInvalidPhone')}</Text> : null}
          <Pressable style={[styles.primary, !name.trim() && styles.disabled]} onPress={() => void onCreate()} disabled={!name.trim()} accessibilityRole="button">
            <Text style={styles.primaryText}>{t('create')}</Text>
          </Pressable>
          <Pressable style={styles.link} onPress={() => setAdding(false)} accessibilityRole="button">
            <Text style={styles.linkText}>{t('cancel')}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <TextInput style={styles.input} value={query} onChangeText={setQuery} placeholder={t('searchCustomer')} placeholderTextColor={colors.muted} autoCorrect={false} />
          <Pressable style={styles.row} onPress={() => pick(null)} accessibilityRole="button">
            <Text style={styles.rowName}>{t(buying ? 'cashSupplier' : 'cashCustomer')}</Text>
          </Pressable>
          <FlatList
            data={shown}
            keyExtractor={(p) => p.id}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={styles.hint}>{t('noCustomers')}</Text>}
            renderItem={({ item }) => (
              <Pressable style={styles.row} onPress={() => pick(item)} accessibilityRole="button">
                <View style={styles.flex}>
                  <Text style={styles.rowName}>{item.name}</Text>
                  {item.phone ? <Text style={styles.sub}>{toBanglaDigits(item.phone)}</Text> : null}
                </View>
                {item.balance > 0 ? <Text style={styles.owes}>{`${t('owes')} ${formatTaka(item.balance, { bnDigits: true })}`}</Text> : null}
                {item.balance < 0 ? <Text style={styles.owes}>{`${t('youOwe')} ${formatTaka(-item.balance, { bnDigits: true })}`}</Text> : null}
                {item.balance < 0 ? (
                  <Pressable
                    style={styles.collect}
                    onPress={() => router.push({ pathname: '/collect', params: { partyId: item.id, name: item.name, due: String(-item.balance), mode: 'pay' } })}
                    accessibilityRole="button"
                  >
                    <Text style={styles.collectText}>{t('payOut')}</Text>
                  </Pressable>
                ) : null}
                {item.balance > 0 && !buying ? (
                  <Pressable
                    style={styles.collect}
                    onPress={() => router.push({ pathname: '/collect', params: { partyId: item.id, name: item.name, due: String(item.balance) } })}
                    accessibilityRole="button"
                  >
                    <Text style={styles.collectText}>{t('collect')}</Text>
                  </Pressable>
                ) : null}
              </Pressable>
            )}
          />
          <Pressable style={styles.primary} onPress={() => { setName(query.trim()); setAdding(true); }} accessibilityRole="button">
            <Text style={styles.primaryText}>{`+ ${t(buying ? 'newSupplier' : 'newCustomer')}`}</Text>
          </Pressable>
          <Pressable style={styles.link} onPress={() => router.back()} accessibilityRole="button">
            <Text style={styles.linkText}>{t('cancel')}</Text>
          </Pressable>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: space[4], gap: space[3] },
  flex: { flex: 1 },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg },
  form: { gap: space[3] },
  input: { minHeight: 52, paddingHorizontal: space[4], borderWidth: 1, borderColor: colors.border, borderRadius: 8, fontSize: 18, color: colors.fg, backgroundColor: colors.surface },
  row: { minHeight: 56, paddingHorizontal: space[4], flexDirection: 'row', alignItems: 'center', gap: space[2], borderBottomWidth: 1, borderBottomColor: colors.border },
  rowName: { fontSize: 18, lineHeight: 27, fontWeight: '600', color: colors.fg },
  sub: { fontSize: 14, lineHeight: 21, color: colors.muted },
  owes: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.danger },
  collect: { minHeight: 48, paddingHorizontal: space[3], borderWidth: 1, borderColor: colors.accent, borderRadius: 8, justifyContent: 'center' },
  collectText: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.accent },
  hint: { fontSize: 16, lineHeight: 24, color: colors.muted, padding: space[4] },
  error: { fontSize: 14, lineHeight: 21, fontWeight: '600', color: colors.danger },
  primary: { minHeight: 56, borderRadius: 8, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: colors.accentOn, fontSize: 18, lineHeight: 27, fontWeight: '600' },
  disabled: { opacity: 0.4 },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 16, lineHeight: 24, color: colors.muted },
});
