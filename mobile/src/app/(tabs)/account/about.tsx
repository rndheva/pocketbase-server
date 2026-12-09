import Constants from 'expo-constants';

import { DocScreen } from '@/components/doc-screen';
import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/context/LanguageContext';
import { LEGAL } from '@/i18n/legal';

export default function AboutScreen() {
  const { lang, t } = useLanguage();
  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <DocScreen
      sections={LEGAL[lang].about}
      header={
        <>
          <ThemedText type="subtitle">bis.in</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('about.version', { v: version })}
          </ThemedText>
        </>
      }
    />
  );
}
