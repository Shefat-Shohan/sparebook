import { getRandomValues } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { uuidv7, validateItem, type ItemError, type ItemField } from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';
import { useSession } from '../src/session/SessionProvider';
import { openShop } from '../src/shopDb';
import { colors, space } from '../src/theme';

const errorText: Record<ItemError, MessageKey> = {
  name_required: 'errItemName',
  name_too_long: 'errItemNameLong',
  price_invalid: 'errPrice',
  cost_invalid: 'errPrice',
};

/** Adds an item in a few seconds, mid-bill: a name and a selling price are enough. */
export default function AddItem() {
  const router = useRouter();
  const { config } = useSession();
  const { name: typed } = useLocalSearchParams<{ name?: string }>();

  const [name, setName] = useState(typed ?? '');
  const [price, setPrice] = useState('');
  const [code, setCode] = useState('');
  const [cost, setCost] = useState('');
  const [errors, setErrors] = useState<Partial<Record<ItemField, ItemError>>>({});
  const [busy, setBusy] = useState(false);
  const priceRef = useRef<ComponentRef<typeof TextInput>>(null);

  const onSave = useCallback(async () => {
    const result = validateItem({ name, code, price, cost });
    if (!result.ok) return setErrors(result.errors);
    if (!config) return;

    setBusy(true);
    const id = uuidv7(getRandomValues);
    const { store } = await openShop(config);
    await store.saveItem({ id, ...result.value });
    // Back to the sale with the new item already added to it.
    router.navigate({ pathname: '/', params: { addedItemId: id } });
  }, [name, code, price, cost, config, router]);

  const fieldError = (field: ItemField) =>
    errors[field] ? <Text style={styles.error}>{t(errorText[errors[field]!])}</Text> : null;

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{t('addItem')}</Text>

          <Text style={styles.label}>{t('itemName')}</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            autoFocus={!typed}
            returnKeyType="next"
            onSubmitEditing={() => priceRef.current?.focus()}
            maxLength={255}
          />
          {fieldError('name')}

          <Text style={styles.label}>{t('sellPrice')}</Text>
          <TextInput
            ref={priceRef}
            style={styles.input}
            value={price}
            onChangeText={setPrice}
            keyboardType="decimal-pad"
            autoFocus={Boolean(typed)}
          />
          {fieldError('price')}

          <Text style={styles.label}>{t('itemCode')}</Text>
          <TextInput style={styles.input} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={100} />

          <Text style={styles.label}>{t('costPrice')}</Text>
          <TextInput style={styles.input} value={cost} onChangeText={setCost} keyboardType="decimal-pad" />
          {fieldError('cost')}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable style={[styles.save, busy && styles.saveDisabled]} onPress={onSave} disabled={busy} accessibilityRole="button">
            <Text style={styles.saveText}>{t('saveAndAdd')}</Text>
          </Pressable>
          <Pressable style={styles.cancel} onPress={() => router.back()} accessibilityRole="button">
            <Text style={styles.cancelText}>{t('cancel')}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  form: { padding: space[4], gap: space[2] },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg, marginBottom: space[2] },
  label: { fontSize: 14, lineHeight: 21, color: colors.muted, marginTop: space[2] },
  input: {
    minHeight: 52, paddingHorizontal: space[4], borderWidth: 1, borderColor: colors.border, borderRadius: 8,
    fontSize: 18, color: colors.fg, backgroundColor: colors.surface,
  },
  error: { fontSize: 14, lineHeight: 21, fontWeight: '600', color: colors.danger },
  footer: { padding: space[4], gap: space[2], borderTopWidth: 1, borderTopColor: colors.border },
  save: { minHeight: 56, borderRadius: 8, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  saveDisabled: { opacity: 0.4 },
  saveText: { color: colors.accentOn, fontSize: 18, lineHeight: 27, fontWeight: '600' },
  cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontSize: 16, lineHeight: 24, color: colors.muted },
});
