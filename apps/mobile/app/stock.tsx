import { getRandomValues } from 'expo-crypto';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { bdToday, countDifference, formatQty, toBanglaDigits, uuidv7 } from '@sparebook/domain';
import { t } from '@sparebook/i18n';
import { buildIndex, search } from '@sparebook/search';
import { useSession } from '../src/session/SessionProvider';
import { openShop } from '../src/shopDb';
import { colors, space } from '../src/theme';

interface StockItem {
  id: string;
  name: string;
  code: string | null;
  stockMilli: number;
}

/** A stock count: type what you counted for the items you checked. Only those change. */
export default function StockCount() {
  const router = useRouter();
  const { config } = useSession();
  const [items, setItems] = useState<StockItem[]>([]);
  const [query, setQuery] = useState('');
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [showHidden, setShowHidden] = useState(false);

  // Reload on every focus, so coming back from editing or hiding an item shows the change.
  useFocusEffect(
    useCallback(() => {
      if (!config) return;
      void openShop(config)
        .then(({ store }) => (showHidden ? store.listHiddenItems() : store.listItems()))
        .then((rows) => setItems(rows.map((r) => ({ id: r.id, name: r.name, code: r.code, stockMilli: r.stockMilli }))));
    }, [config, showHidden]),
  );

  const index = useMemo(() => buildIndex(items), [items]);
  const shown = useMemo(() => (query.trim() ? (search(index, query, 50) as StockItem[]) : items), [index, items, query]);

  // Work out every typed count against what the phone shows. Counts kept while searching still count.
  const { changes, invalid } = useMemo(() => {
    const changes: { id: string; itemId: string; deltaMilli: number }[] = [];
    let invalid = false;
    for (const item of items) {
      const text = counts[item.id];
      if (text === undefined) continue;
      const delta = countDifference(item.stockMilli, text);
      if (delta === null) invalid = true;
      else if (delta !== 0) changes.push({ id: '', itemId: item.id, deltaMilli: delta });
    }
    return { changes, invalid };
  }, [items, counts]);

  const onSave = useCallback(async () => {
    if (!config || changes.length === 0 || invalid || busy) return;
    setBusy(true); // a second tap must not record the same count twice
    const { store } = await openShop(config);
    await store.saveStockAdjustment({
      id: uuidv7(getRandomValues),
      docDate: bdToday(),
      lines: changes.map((c) => ({ ...c, id: uuidv7(getRandomValues) })),
    });
    router.back();
  }, [config, changes, invalid, busy, router]);

  const canSave = changes.length > 0 && !invalid && !busy;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.head}>
        <Text style={styles.title}>{t('stockCountTitle')}</Text>
        <Text style={styles.muted}>{t('stockCountHint')}</Text>
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={setQuery}
          placeholder={t('searchStockItem')}
          placeholderTextColor={colors.muted}
          autoCorrect={false}
          autoCapitalize="none"
        />
      </View>

      <FlatList
        data={shown}
        keyExtractor={(i) => i.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => {
          const text = counts[item.id] ?? '';
          const bad = text.trim() !== '' && countDifference(item.stockMilli, text) === null;
          return (
            <View style={styles.row}>
              <Pressable
                style={styles.flex}
                onPress={() => router.push({ pathname: '/item', params: { itemId: item.id } })}
                accessibilityRole="button"
              >
                <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
                <Text style={item.stockMilli < 0 ? styles.negative : styles.muted}>
                  {`${t('shown')} ${item.stockMilli < 0 ? '−' : ''}${formatQty(Math.abs(item.stockMilli), true)}`}
                </Text>
              </Pressable>
              <TextInput
                style={[styles.count, bad && styles.countBad]}
                value={text}
                onChangeText={(v) => setCounts((c) => ({ ...c, [item.id]: v }))}
                placeholder={t('counted')}
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
              />
            </View>
          );
        }}
      />

      <View style={styles.footer}>
        <Pressable style={styles.link} onPress={() => setShowHidden((v) => !v)} accessibilityRole="button">
          <Text style={styles.hiddenLink}>{showHidden ? t('stockCountTitle') : t('hiddenItems')}</Text>
        </Pressable>
        {invalid ? <Text style={styles.error}>{t('errCount')}</Text> : null}
        {changes.length > 0 ? <Text style={styles.muted}>{`${toBanglaDigits(String(changes.length))} ${t('changedItems')}`}</Text> : null}
        <Pressable style={[styles.save, !canSave && styles.disabled]} onPress={() => void onSave()} disabled={!canSave} accessibilityRole="button">
          <Text style={styles.saveText}>{t('saveCount')}</Text>
        </Pressable>
        <Pressable style={styles.link} onPress={() => router.back()} accessibilityRole="button">
          <Text style={styles.muted}>{t('cancel')}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  head: { padding: space[4], gap: space[2] },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg },
  muted: { fontSize: 14, lineHeight: 21, color: colors.muted },
  negative: { fontSize: 14, lineHeight: 21, color: colors.danger },
  input: { minHeight: 48, paddingHorizontal: space[3], borderWidth: 1, borderColor: colors.border, borderRadius: 8, fontSize: 16, color: colors.fg, backgroundColor: colors.surface },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], borderBottomWidth: 1, borderBottomColor: colors.border },
  name: { fontSize: 16, lineHeight: 24, color: colors.fg },
  count: { width: 104, minHeight: 48, paddingHorizontal: space[3], borderWidth: 1, borderColor: colors.border, borderRadius: 8, fontSize: 18, color: colors.fg, backgroundColor: colors.surface, textAlign: 'center' },
  countBad: { borderColor: colors.danger, borderWidth: 2 },
  footer: { padding: space[4], gap: space[2], borderTopWidth: 1, borderTopColor: colors.border },
  error: { fontSize: 14, lineHeight: 21, fontWeight: '600', color: colors.danger },
  save: { minHeight: 56, borderRadius: 8, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
  saveText: { color: colors.accentOn, fontSize: 18, lineHeight: 27, fontWeight: '600' },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  hiddenLink: { fontSize: 14, lineHeight: 21, color: colors.accent },
});
