import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '@sparebook/i18n';
import { useSession } from '../src/session/SessionProvider';
import { colors, space } from '../src/theme';

/** Shown after login when the phone's owner has no shop yet, or belongs to several. */
export default function ChooseShop() {
  const { shops, chooseShop, createShop, signOut } = useSession();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const onCreate = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    try {
      await createShop(name.trim());
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }, [name, createShop]);

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>{t('shopTitle')}</Text>

      {shops.length > 0 ? (
        <View style={styles.group}>
          <Text style={styles.label}>{t('pickShop')}</Text>
          {shops.map((shop) => (
            <Pressable key={shop.id} style={styles.shop} onPress={() => void chooseShop(shop.id)} accessibilityRole="button">
              <Text style={styles.shopName}>{shop.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.group}>
        <Text style={styles.label}>{t('createShopTitle')}</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder={t('shopName')}
          placeholderTextColor={colors.muted}
          maxLength={100}
        />
        <Pressable
          style={[styles.button, (busy || name.trim() === '') && styles.buttonDisabled]}
          onPress={onCreate}
          disabled={busy || name.trim() === ''}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>{t('create')}</Text>
        </Pressable>
        {failed ? <Text style={styles.error}>{t('errUnknown')}</Text> : null}
      </View>

      <Pressable style={styles.link} onPress={() => void signOut()} accessibilityRole="button">
        <Text style={styles.linkText}>{t('logout')}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: space[6], gap: space[6], justifyContent: 'center' },
  title: { fontSize: 24, lineHeight: 36, fontWeight: '700', color: colors.fg },
  group: { gap: space[3] },
  label: { fontSize: 16, lineHeight: 24, color: colors.muted },
  shop: {
    minHeight: 56, paddingHorizontal: space[4], borderWidth: 1, borderColor: colors.border, borderRadius: 8,
    backgroundColor: colors.surface, justifyContent: 'center',
  },
  shopName: { fontSize: 18, lineHeight: 27, fontWeight: '600', color: colors.fg },
  input: {
    minHeight: 56, paddingHorizontal: space[4], borderWidth: 1, borderColor: colors.border, borderRadius: 8,
    fontSize: 18, color: colors.fg, backgroundColor: colors.surface,
  },
  button: { minHeight: 56, borderRadius: 8, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  buttonDisabled: { opacity: 0.4 },
  buttonText: { color: colors.accentOn, fontSize: 18, lineHeight: 27, fontWeight: '600' },
  error: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.danger },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 16, lineHeight: 24, color: colors.muted },
});
