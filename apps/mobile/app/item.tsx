import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatDate, formatQty, formatTaka, toBanglaDigits, validateItem, type ItemError, type ItemField } from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';
import type { ItemHistoryRow, StockedItem } from '@sparebook/sync-client';
import { useSession } from '../src/session/SessionProvider';
import { openShop } from '../src/shopDb';
import { colors, space } from '../src/theme';

const errorText: Record<ItemError, MessageKey> = {
  name_required: 'errItemName',
  name_too_long: 'errItemNameLong',
  price_invalid: 'errPrice',
  cost_invalid: 'errPrice',
};

const typeLabel: Record<string, MessageKey> = { sale: 'typeSale', purchase: 'typePurchase', stock_adjustment: 'typeAdjust' };

/** poisha as the text a shopkeeper types: 21000 gives "210", 21050 gives "210.5". */
const takaText = (poisha: number) => String(poisha / 100);

/** One item: change its name, code and prices, hide it, and read everything that ever happened to it. */
export default function ItemDetail() {
  const router = useRouter();
  const { config } = useSession();
  const { itemId } = useLocalSearchParams<{ itemId: string }>();

  const [item, setItem] = useState<StockedItem | null>(null);
  const [hidden, setHidden] = useState(false);
  const [history, setHistory] = useState<ItemHistoryRow[]>([]);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [price, setPrice] = useState('');
  const [cost, setCost] = useState('');
  const [errors, setErrors] = useState<Partial<Record<ItemField, ItemError>>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!config || !itemId) return;
    const { store } = await openShop(config);
    const [visible, hiddenItems, rows] = await Promise.all([store.listItems(), store.listHiddenItems(), store.itemHistory(itemId)]);
    const found = visible.find((i) => i.id === itemId) ?? hiddenItems.find((i) => i.id === itemId) ?? null;
    setHidden(!visible.some((i) => i.id === itemId));
    setItem(found);
    setHistory(rows);
    if (found) {
      setName(found.name);
      setCode(found.code ?? '');
      setPrice(takaText(found.price));
      setCost(found.cost > 0 ? takaText(found.cost) : '');
    }
  }, [config, itemId]);

  useEffect(() => {
    void load();
  }, [load]);

  const onSave = useCallback(async () => {
    if (!config || !item || busy) return;
    const result = validateItem({ name, code, price, cost });
    if (!result.ok) return setErrors(result.errors);
    setBusy(true);
    const { store } = await openShop(config);
    await store.saveItem({ id: item.id, ...result.value });
    router.back();
  }, [config, item, busy, name, code, price, cost, router]);

  const toggleHidden = useCallback(async () => {
    if (!config || !item) return;
    const { store } = await openShop(config);
    await store.setItemHidden(item.id, !hidden);
    router.back();
  }, [config, item, hidden, router]);

  const onHidePress = useCallback(() => {
    if (hidden) return void toggleHidden();
    Alert.alert(t('hideItem'), t('hideConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('hideItem'), style: 'destructive', onPress: () => void toggleHidden() },
    ]);
  }, [hidden, toggleHidden]);

  if (!item) return <SafeAreaView style={styles.screen} />;

  const fieldError = (f: ItemField) => (errors[f] ? <Text style={styles.error}>{t(errorText[errors[f]!])}</Text> : null);

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{t('itemDetailTitle')}</Text>
        <Text style={item.stockMilli < 0 ? styles.negative : styles.muted}>
          {`${t('stockNow')} ${item.stockMilli < 0 ? '−' : ''}${formatQty(Math.abs(item.stockMilli), true)}${hidden ? ` · ${t('hiddenBadge')}` : ''}`}
        </Text>

        <Text style={styles.label}>{t('itemName')}</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={255} />
        {fieldError('name')}
        <Text style={styles.label}>{t('sellPrice')}</Text>
        <TextInput style={styles.input} value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
        {fieldError('price')}
        <Text style={styles.label}>{t('itemCode')}</Text>
        <TextInput style={styles.input} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={100} />
        <Text style={styles.label}>{t('costPrice')}</Text>
        <TextInput style={styles.input} value={cost} onChangeText={setCost} keyboardType="decimal-pad" />
        {fieldError('cost')}

        <Pressable style={[styles.save, busy && styles.disabled]} onPress={() => void onSave()} disabled={busy} accessibilityRole="button">
          <Text style={styles.saveText}>{t('saveChanges')}</Text>
        </Pressable>
        <Pressable style={styles.link} onPress={onHidePress} accessibilityRole="button">
          <Text style={hidden ? styles.linkText : styles.linkDanger}>{t(hidden ? 'showItem' : 'hideItem')}</Text>
        </Pressable>

        <Text style={styles.section}>{t('historyTitle')}</Text>
        {history.length === 0 ? <Text style={styles.muted}>{t('noHistory')}</Text> : null}
        {history.map((h) => (
          <View key={`${h.documentId}-${h.stockDeltaMilli}`} style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>{`${t(typeLabel[h.type] ?? 'memo')} · ${formatDate(h.docDate)}`}</Text>
              <Text style={styles.muted}>
                {`${h.series}-${toBanglaDigits(String(h.number))}${h.party ? ` · ${h.party}` : ''}`}
              </Text>
            </View>
            <View style={styles.right}>
              <Text style={h.stockDeltaMilli < 0 ? styles.out : styles.in}>
                {`${h.stockDeltaMilli < 0 ? '−' : '+'}${formatQty(Math.abs(h.stockDeltaMilli), true)}`}
              </Text>
              <Text style={styles.muted}>{formatTaka(Math.abs(h.amount), { bnDigits: true })}</Text>
            </View>
          </View>
        ))}
      </ScrollView>
      <Pressable style={styles.link} onPress={() => router.back()} accessibilityRole="button">
        <Text style={styles.muted}>{t('cancel')}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: { padding: space[4], gap: space[2] },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg },
  muted: { fontSize: 14, lineHeight: 21, color: colors.muted },
  negative: { fontSize: 14, lineHeight: 21, color: colors.danger },
  label: { fontSize: 14, lineHeight: 21, color: colors.muted, marginTop: space[2] },
  input: { minHeight: 52, paddingHorizontal: space[4], borderWidth: 1, borderColor: colors.border, borderRadius: 8, fontSize: 18, color: colors.fg, backgroundColor: colors.surface },
  error: { fontSize: 14, lineHeight: 21, fontWeight: '600', color: colors.danger },
  save: { minHeight: 56, borderRadius: 8, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginTop: space[3] },
  disabled: { opacity: 0.4 },
  saveText: { color: colors.accentOn, fontSize: 18, lineHeight: 27, fontWeight: '600' },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.accent },
  linkDanger: { fontSize: 16, lineHeight: 24, color: colors.danger },
  section: { fontSize: 14, lineHeight: 21, fontWeight: '700', color: colors.muted, marginTop: space[4] },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space[2], borderBottomWidth: 1, borderBottomColor: colors.border },
  rowTitle: { fontSize: 16, lineHeight: 24, color: colors.fg },
  right: { alignItems: 'flex-end' },
  in: { fontSize: 16, lineHeight: 24, fontWeight: '700', color: colors.success },
  out: { fontSize: 16, lineHeight: 24, fontWeight: '700', color: colors.danger },
});
