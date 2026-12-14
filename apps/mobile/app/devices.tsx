import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatDate } from '@sparebook/domain';
import { t } from '@sparebook/i18n';
import { createAuthApi, type Device } from '@sparebook/sync-client';
import { useSession } from '../src/session/SessionProvider';
import { colors, space } from '../src/theme';

/** Bangladesh is UTC+6; the server sends UTC. */
const bdDay = (iso: string) => new Date(new Date(iso).getTime() + 6 * 3600 * 1000).toISOString().slice(0, 10);

/** The phones signed in to this account. A lost or stolen phone can be signed out from here. */
export default function Devices() {
  const router = useRouter();
  const { config } = useSession();
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!config) return;
    try {
      setDevices(await createAuthApi(config.baseUrl).listDevices(config.token));
      setFailed(false);
    } catch {
      setFailed(true); // offline, or the server is down: the list needs the internet
    }
  }, [config]);

  useEffect(() => {
    void load();
  }, [load]);

  const signOutDevice = useCallback(
    (d: Device) => {
      Alert.alert(d.name, t('signOutDeviceConfirm'), [
        { text: t('stay'), style: 'cancel' },
        {
          text: t('signOutDevice'),
          style: 'destructive',
          onPress: () => {
            if (!config) return;
            void createAuthApi(config.baseUrl)
              .revokeDevice(config.token, d.id)
              .then(load, () => Alert.alert(d.name, t('devicesError')));
          },
        },
      ]);
    },
    [config, load],
  );

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.head}>
        <Text style={styles.title}>{t('devicesTitle')}</Text>
        <Text style={styles.muted}>{t('devicesHint')}</Text>
      </View>
      {failed ? <Text style={styles.error}>{t('devicesError')}</Text> : null}
      <FlatList
        data={devices ?? []}
        keyExtractor={(d) => String(d.id)}
        renderItem={({ item: d }) => (
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.name}>{d.current ? `${d.name} · ${t('thisPhone')}` : d.name}</Text>
              <Text style={styles.muted}>
                {`${t('lastUsed')}: ${d.lastUsedAt ? formatDate(bdDay(d.lastUsedAt), true) : t('neverUsed')}`}
              </Text>
              {d.createdAt ? <Text style={styles.muted}>{`${t('signedInOn')}: ${formatDate(bdDay(d.createdAt), true)}`}</Text> : null}
            </View>
            {d.current ? null : (
              <Pressable style={styles.signOut} onPress={() => signOutDevice(d)} accessibilityRole="button">
                <Text style={styles.signOutText}>{t('signOutDevice')}</Text>
              </Pressable>
            )}
          </View>
        )}
      />
      <Pressable style={styles.close} onPress={() => router.back()} accessibilityRole="button">
        <Text style={styles.muted}>{t('cancel')}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  head: { padding: space[4], gap: space[1] },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg },
  muted: { fontSize: 14, lineHeight: 21, color: colors.muted },
  error: { fontSize: 14, lineHeight: 21, fontWeight: '600', color: colors.danger, paddingHorizontal: space[4] },
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], borderBottomWidth: 1, borderBottomColor: colors.border },
  name: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.fg },
  signOut: { minHeight: 48, paddingHorizontal: space[3], borderRadius: 8, borderWidth: 1, borderColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  signOutText: { fontSize: 14, lineHeight: 21, fontWeight: '600', color: colors.danger },
  close: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
