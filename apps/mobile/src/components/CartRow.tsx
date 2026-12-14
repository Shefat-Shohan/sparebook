import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatQty, formatTaka, lineTotal, type CartLine } from '@sparebook/domain';
import { t } from '@sparebook/i18n';
import { colors, space } from '../theme';

interface Props {
  line: CartLine;
  onChangeQty: (itemId: string, qtyMilli: number) => void;
}

function CartRowBase({ line, onChangeQty }: Props) {
  return (
    <View style={styles.row}>
      <View style={styles.main}>
        <Text style={styles.name} numberOfLines={2}>{line.name}</Text>
        <Text style={styles.rate}>{formatTaka(line.rate, { bnDigits: true })}</Text>
      </View>
      <Pressable
        style={styles.step}
        onPress={() => onChangeQty(line.itemId, line.qtyMilli - 1000)}
        accessibilityRole="button"
        accessibilityLabel={t('decrease')}
      >
        <Text style={styles.stepText}>−</Text>
      </Pressable>
      <Text style={styles.qty}>{formatQty(line.qtyMilli, true)}</Text>
      <Pressable
        style={styles.step}
        onPress={() => onChangeQty(line.itemId, line.qtyMilli + 1000)}
        accessibilityRole="button"
        accessibilityLabel={t('increase')}
      >
        <Text style={styles.stepText}>+</Text>
      </Pressable>
      <Text style={styles.amount}>{formatTaka(lineTotal(line), { bnDigits: true })}</Text>
    </View>
  );
}

export const CartRow = memo(CartRowBase);

const styles = StyleSheet.create({
  row: {
    minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: space[2],
    paddingHorizontal: space[4], borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  main: { flex: 1, paddingVertical: space[2] },
  name: { fontSize: 16, lineHeight: 24, color: colors.fg },
  rate: { fontSize: 14, lineHeight: 21, color: colors.muted },
  step: {
    width: 48, height: 48, borderRadius: 8, borderWidth: 1, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface,
  },
  stepText: { fontSize: 24, lineHeight: 30, color: colors.fg },
  qty: { minWidth: 32, textAlign: 'center', fontSize: 18, lineHeight: 27, fontWeight: '700', color: colors.fg },
  amount: { minWidth: 72, textAlign: 'right', fontSize: 16, lineHeight: 24, fontWeight: '700', color: colors.fg },
});
