import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing, Brand } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, login } from '@/services/ApiService';
import { validateLogin } from '@/utils/validators';

export default function LoginScreen() {
  const theme = useTheme();
  const { signIn, sessionExpired } = useAuth();
  const { t } = useLanguage();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState('');

  async function handleLogin() {
    setServerError('');

    const result = validateLogin({ email, password }, t);
    setErrors(result);
    if (result.email || result.password) return;

    setLoading(true);
    try {
      const session = await login(email, password);
      signIn(session);
    } catch (e) {
      setServerError(e instanceof ApiError ? e.message : t('login.error'));
    } finally {
      setLoading(false);
    }
  }

  const inputStyle = (hasError: boolean) => [
    styles.input,
    {
      color: theme.text,
      backgroundColor: theme.backgroundElement,
      borderColor: hasError ? '#D93025' : theme.backgroundSelected,
    },
  ];

  return (
    <ThemedView style={styles.flex}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <ThemedText type="subtitle">bis.in</ThemedText>

            <ThemedText type="smallBold">{t('login.email')}</ThemedText>
            <TextInput
              style={inputStyle(!!errors.email)}
              value={email}
              onChangeText={setEmail}
              placeholder="nama@email.com"
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              editable={!loading}
            />
            {!!errors.email && <ThemedText style={styles.error}>{errors.email}</ThemedText>}

            <ThemedText type="smallBold" style={styles.label}>
              {t('login.password')}
            </ThemedText>
            <TextInput
              style={inputStyle(!!errors.password)}
              value={password}
              onChangeText={setPassword}
              placeholder={t('login.passwordHint')}
              placeholderTextColor={theme.textSecondary}
              secureTextEntry
              autoCapitalize="none"
              editable={!loading}
              onSubmitEditing={handleLogin}
            />
            {!!errors.password && <ThemedText style={styles.error}>{errors.password}</ThemedText>}

            {sessionExpired && !serverError && (
              <View style={styles.noticeBox}>
                <ThemedText style={styles.noticeText}>{t('login.sessionExpired')}</ThemedText>
              </View>
            )}

            {!!serverError && (
              <View style={styles.errorBox}>
                <ThemedText style={styles.errorBoxText}>{serverError}</ThemedText>
              </View>
            )}

            <Pressable
              onPress={handleLogin}
              disabled={loading}
              style={({ pressed }) => [
                styles.button,
                (pressed || loading) && styles.buttonDim,
              ]}>
              {loading ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <ThemedText style={styles.buttonText}>{t('login.submit')}</ThemedText>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: {
    flexGrow: 1,
    backgroundColor: Brand.warmWhite,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.four,
  },
  card: { width: '100%', maxWidth: 420, gap: Spacing.three, backgroundColor: '#FFFFFF', borderRadius: 26, padding: 26, borderWidth: 1, borderColor: '#E9DFC8', shadowColor: '#463711', shadowOpacity: 0.08, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 4 },
  subtitle: { marginBottom: Spacing.three },
  label: { marginTop: Spacing.two },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
    fontSize: 16,
  },
  error: { color: '#D93025', fontSize: 13, lineHeight: 18 },
  errorBox: {
    backgroundColor: '#FDECEA',
    borderRadius: 8,
    padding: Spacing.three,
    marginTop: Spacing.two,
  },
  errorBoxText: { color: '#B3261E', fontSize: 14, lineHeight: 20 },
  noticeBox: {
    backgroundColor: '#FBECC4',
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  noticeText: { color: Brand.goldText, fontSize: 14, lineHeight: 20 },
  button: {
    backgroundColor: Brand.mustard,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: Spacing.three,
  },
  buttonDim: { opacity: 0.7 },
  buttonText: { color: Brand.charcoal, fontWeight: 800 },
});
