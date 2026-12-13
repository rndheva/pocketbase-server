import { Stack } from 'expo-router';

import { useLanguage } from '@/context/LanguageContext';

export default function AccountLayout() {
  const { t } = useLanguage();

  return (
    <Stack>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="report" options={{ title: t('account.report') }} />
      <Stack.Screen name="privacy" options={{ title: t('account.privacy') }} />
      <Stack.Screen name="terms" options={{ title: t('account.terms') }} />
      <Stack.Screen name="about" options={{ title: t('account.about') }} />
    </Stack>
  );
}
