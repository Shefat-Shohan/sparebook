import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { normalizePhone, toAsciiDigits, toBanglaDigits } from '@sparebook/domain';
import { t, type MessageKey } from '@sparebook/i18n';
import { loginFailure, type LoginFailure } from '@sparebook/sync-client';
import { useSession } from '../src/session/SessionProvider';
import { colors, space } from '../src/theme';

const RESEND_SECONDS = 30;

const failureText: Record<LoginFailure, MessageKey> = {
  invalid_phone: 'errInvalidPhone',
  wrong_code: 'errWrongCode',
  too_many_requests: 'errTooMany',
  network: 'errNetwork',
  unknown: 'errUnknown',
};

export default function Login() {
  const { requestCode, verifyCode } = useSession();
  const [phoneInput, setPhoneInput] = useState('');
  const [phone, setPhone] = useState<string | null>(null); // set once a code has been sent
  const [code, setCode] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const sendCode = useCallback(async () => {
    const normalized = normalizePhone(phoneInput);
    if (!normalized) return setError('errInvalidPhone');
    setBusy(true);
    setError(null);
    try {
      await requestCode(normalized);
      setPhone(normalized);
      setCode('');
      setWait(RESEND_SECONDS);
    } catch (e) {
      setError(failureText[loginFailure(e)]);
    } finally {
      setBusy(false);
    }
  }, [phoneInput, requestCode]);

  const submitCode = useCallback(async () => {
    if (!phone) return;
    const digits = toAsciiDigits(code);
    if (!/^\d{6}$/.test(digits)) return setError('errWrongCode');
    setBusy(true);
    setError(null);
    try {
      await verifyCode(phone, digits); // on success the app moves to the next screen by itself
    } catch (e) {
      setError(failureText[loginFailure(e)]);
      setBusy(false);
    }
  }, [phone, code, verifyCode]);

  const changeNumber = useCallback(() => {
    setPhone(null);
    setCode('');
    setError(null);
  }, []);

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.brand}>{t('appName')}</Text>
      <Text style={styles.title}>{t('loginTitle')}</Text>

      {phone === null ? (
        <View style={styles.form}>
          <Text style={styles.label}>{t('phoneLabel')}</Text>
          <TextInput
            style={styles.input}
            value={phoneInput}
            onChangeText={setPhoneInput}
            placeholder={t('phonePlaceholder')}
            placeholderTextColor={colors.muted}
            keyboardType="phone-pad"
            autoFocus
            autoComplete="tel"
            maxLength={20}
          />
          <PrimaryButton label={t('sendCode')} onPress={sendCode} disabled={busy || phoneInput.trim() === ''} />
        </View>
      ) : (
        <View style={styles.form}>
          <Text style={styles.label}>{t('codeLabel')}</Text>
          <Text style={styles.phone}>{toBanglaDigits(phone)}</Text>
          <TextInput
            style={[styles.input, styles.codeInput]}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoFocus
            autoComplete="sms-otp"
            textContentType="oneTimeCode"
            maxLength={6}
          />
          <PrimaryButton label={t('verify')} onPress={submitCode} disabled={busy || code.length < 6} />
          <Pressable style={styles.link} onPress={sendCode} disabled={busy || wait > 0} accessibilityRole="button">
            <Text style={wait > 0 || busy ? styles.linkDisabled : styles.linkText}>
              {wait > 0 ? `${t('resendIn')} ${toBanglaDigits(String(wait))}` : t('resend')}
            </Text>
          </Pressable>
          <Pressable style={styles.link} onPress={changeNumber} accessibilityRole="button">
            <Text style={styles.linkText}>{t('changeNumber')}</Text>
          </Pressable>
        </View>
      )}

      {error ? <Text style={styles.error}>{t(error)}</Text> : null}
    </SafeAreaView>
  );
}

function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable
      style={[styles.button, disabled && styles.buttonDisabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: space[6], justifyContent: 'center', gap: space[3] },
  brand: { fontSize: 28, lineHeight: 42, fontWeight: '700', color: colors.accent },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: colors.fg },
  form: { gap: space[3], marginTop: space[3] },
  label: { fontSize: 16, lineHeight: 24, color: colors.muted },
  phone: { fontSize: 18, lineHeight: 27, fontWeight: '700', color: colors.fg },
  input: {
    minHeight: 56, paddingHorizontal: space[4], borderWidth: 1, borderColor: colors.border, borderRadius: 8,
    fontSize: 20, color: colors.fg, backgroundColor: colors.surface,
  },
  codeInput: { letterSpacing: 8, textAlign: 'center', fontSize: 24 },
  button: { minHeight: 56, borderRadius: 8, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  buttonDisabled: { opacity: 0.4 },
  buttonText: { color: colors.accentOn, fontSize: 18, lineHeight: 27, fontWeight: '600' },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 16, lineHeight: 24, color: colors.accent, fontWeight: '600' },
  linkDisabled: { fontSize: 16, lineHeight: 24, color: colors.muted },
  error: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.danger },
});
