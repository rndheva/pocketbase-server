import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/hooks/use-theme';
import type { Lang } from '@/i18n/strings';

const OPTIONS: Lang[] = ['id', 'en'];

// Tombol kecil "ID | EN" untuk mengganti bahasa. Dipakai di Beranda dan Akun.
export function LanguageToggle() {
  const { lang, setLang, t } = useLanguage();
  const theme = useTheme();

  return (
    <View style={[styles.wrap, { backgroundColor: theme.backgroundSelected }]}>
      {OPTIONS.map((option) => {
        const active = option === lang;
        return (
          <Pressable
            key={option}
            onPress={() => setLang(option)}
            accessibilityRole="button"
            accessibilityLabel={`${t('lang.label')}: ${option.toUpperCase()}`}
            accessibilityState={{ selected: active }}
            style={[styles.option, active && styles.optionActive]}>
            <ThemedText
              type="smallBold"
              style={active ? styles.textActive : { color: theme.textSecondary }}>
              {option.toUpperCase()}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', borderRadius: 999, padding: 3 },
  option: { paddingVertical: 4, paddingHorizontal: 12, borderRadius: 999 },
  optionActive: { backgroundColor: Brand.mustard },
  textActive: { color: Brand.charcoal },
});
