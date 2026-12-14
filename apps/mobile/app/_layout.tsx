import { Stack } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SessionProvider, useSession } from '../src/session/SessionProvider';
import { colors } from '../src/theme';

/** Each screen is only reachable in its own state, so a signed-out phone can never open the counter. */
function Gate() {
  const { status } = useSession();

  if (status === 'loading') {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={status === 'ready'}>
        <Stack.Screen name="index" />
        <Stack.Screen name="add-item" options={{ presentation: 'modal' }} />
        <Stack.Screen name="printer" options={{ presentation: 'modal' }} />
        <Stack.Screen name="party" options={{ presentation: 'modal' }} />
        <Stack.Screen name="collect" options={{ presentation: 'modal' }} />
        <Stack.Screen name="purchase" options={{ presentation: 'modal' }} />
        <Stack.Screen name="report" options={{ presentation: 'modal' }} />
        <Stack.Screen name="stock" options={{ presentation: 'modal' }} />
        <Stack.Screen name="item" options={{ presentation: 'modal' }} />
        <Stack.Screen name="rejected" options={{ presentation: 'modal' }} />
        <Stack.Screen name="memos" options={{ presentation: 'modal' }} />
        <Stack.Screen name="devices" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={status === 'signedOut'}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'needsShop'}>
        <Stack.Screen name="shop" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <Gate />
    </SessionProvider>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
});
