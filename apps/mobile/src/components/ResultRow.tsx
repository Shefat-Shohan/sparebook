import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatQty, formatTaka } from '@sparebook/domain';
import { t } from '@sparebook/i18n';
import type { CounterItem } from '../types';
import { colors, space } from '../theme';

interface Props {
  item: CounterItem;
  onAdd: (item: CounterItem) => void;
}

function ResultRowBase({ item, onAdd }: Props) {
  const inStock = (item.stockMilli ?? 0) > 0;
  return (
    <Pressable style={styles.row} onPress={() => onAdd(item)} accessibilityRole="button">
      <View style={styles.main}>
        <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
        <Text style={inStock ? styles.stockOk : styles.stockOut}>
          {`${t('stock')} ${formatQty(Math.max(0, item.stockMilli ?? 0), true)}`}
        </Text>
      </View>
      <Text style={styles.price}>{formatTaka(item.rate, { bnDigits: true })}</Text>
    </Pressable>
  );
}

export const ResultRow = memo(ResultRowBase);

const styles = StyleSheet.create({
  row: {
    minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space[3],
    paddingHorizontal: space[4], borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  main: { flex: 1, paddingVertical: space[2] },
  name: { fontSize: 16, lineHeight: 24, color: colors.fg },
  stockOk: { fontSize: 14, lineHeight: 21, color: colors.success },
  stockOut: { fontSize: 14, lineHeight: 21, color: colors.danger },
  price: { fontSize: 18, lineHeight: 27, fontWeight: '700', color: colors.fg },
});
