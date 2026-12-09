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
import { BottomTabInset, MaxContentWidth, Spacing, Brand } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/hooks/use-theme';
import type { StringKey } from '@/i18n/strings';
import { ApiError, postReport } from '@/services/ApiService';
import { REPORT_CATEGORIES, REPORT_MAX_LENGTH, REPORT_MIN_LENGTH, validateReport } from '@/utils/validators';

// Form laporan dan keluhan. Validasi ada di utils/validators.js, pengiriman lewat ApiService.
export default function ReportScreen() {
  const { t } = useLanguage();
  const theme = useTheme();

  const [category, setCategory] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState({ category: '', message: '' });
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [done, setDone] = useState(false);

  // Pesan error dari validator berupa kunci terjemahan, diubah jadi teks sesuai bahasa.
  const errorText = (key: string) => (key ? t(key as StringKey, { min: REPORT_MIN_LENGTH, max: REPORT_MAX_LENGTH }) : '');

  async function handleSend() {
    setSendError('');
    const result = validateReport({ category, message });
    setErrors(result);
    if (result.category || result.message) return;

    setSending(true);
    try {
      await postReport({ category, message });
      setDone(true);
    } catch (e) {
      setSendError(e instanceof ApiError ? e.message : t('report.error'));
    } finally {
      setSending(false);
    }
  }

  function startAnother() {
    setCategory('');
    setMessage('');
    setErrors({ category: '', message: '' });
    setDone(false);
  }

  if (done) {
    return (
      <ThemedView style={[styles.flex, styles.doneWrap]}>
        <ThemedText type="subtitle">{t('report.done.title')}</ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.center}>
          {t('report.done.body')}
        </ThemedText>
        <Pressable onPress={startAnother} style={styles.button}>
          <ThemedText style={styles.buttonText}>{t('report.done.another')}</ThemedText>
        </Pressable>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.flex}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ThemedText type="small" themeColor="textSecondary">
            {t('report.intro')}
          </ThemedText>

          <ThemedText type="smallBold">{t('report.category')}</ThemedText>
          <View style={styles.chipRow}>
            {REPORT_CATEGORIES.map((c: string) => {
              const active = c === category;
              return (
                <Pressable
                  key={c}
                  onPress={() => {
                    setCategory(c);
                    if (errors.category) setErrors((e) => ({ ...e, category: '' }));
                  }}
                  accessibilityState={{ selected: active }}
                  style={[styles.chip, { backgroundColor: active ? Brand.mustard : theme.backgroundSelected }]}>
                  <ThemedText type="small" style={active ? styles.chipTextActive : undefined}>
                    {t(`report.cat.${c}` as StringKey)}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
          {!!errors.category && (
            <ThemedText type="small" style={styles.errorText}>
              {errorText(errors.category)}
            </ThemedText>
          )}

          <ThemedText type="smallBold">{t('report.message')}</ThemedText>
          <TextInput
            style={[
              styles.input,
              {
                color: theme.text,
                backgroundColor: theme.backgroundElement,
                borderColor: errors.message ? '#D93025' : theme.backgroundSelected,
              },
            ]}
            value={message}
            onChangeText={(text) => {
              setMessage(text);
              if (errors.message) setErrors((e) => ({ ...e, message: '' }));
            }}
            placeholder={t('report.placeholder')}
            placeholderTextColor={theme.textSecondary}
            multiline
            textAlignVertical="top"
            editable={!sending}
          />
          <View style={styles.counterRow}>
            <ThemedText type="small" style={[styles.errorText, styles.flex]}>
              {errorText(errors.message)}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {message.trim().length}/{REPORT_MAX_LENGTH}
            </ThemedText>
          </View>

          {!!sendError && (
            <View style={styles.errorBox}>
              <ThemedText style={styles.errorBoxText}>{sendError}</ThemedText>
            </View>
          )}

          <Pressable
            onPress={handleSend}
            disabled={sending}
            style={({ pressed }) => [styles.button, (pressed || sending) && styles.dim]}>
            {sending ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <ThemedText style={styles.buttonText}>{t('report.send')}</ThemedText>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  doneWrap: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  center: { textAlign: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  chipTextActive: { color: Brand.charcoal, fontWeight: 700 },
  input: {
    minHeight: 140,
    borderWidth: 1,
    borderRadius: 14,
    padding: Spacing.three,
    fontSize: 16,
  },
  counterRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  errorText: { color: '#B3261E' },
  errorBox: { backgroundColor: '#FDECEA', borderRadius: 10, padding: Spacing.three },
  errorBoxText: { color: '#B3261E' },
  button: {
    backgroundColor: Brand.mustard,
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: Spacing.five,
    alignItems: 'center',
    marginTop: Spacing.two,
  },
  buttonText: { color: Brand.charcoal, fontWeight: 700 },
  dim: { opacity: 0.6 },
});
