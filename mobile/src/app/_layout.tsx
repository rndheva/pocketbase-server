import { DefaultTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { Brand } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { LanguageProvider } from '@/context/LanguageContext';

SplashScreen.preventAutoHideAsync();

function RootStack() {
  const { user } = useAuth();

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="route-detail" options={{ animation: 'slide_from_right' }} />
      </Stack.Protected>
    </Stack>
  );
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={crash.screen}>
      <Text style={crash.title}>Terjadi kesalahan pada aplikasi</Text>
      <Text style={crash.subtitle}>Something went wrong</Text>
      <Text style={crash.body}>
        Aplikasi tidak berhenti dan datamu aman. Tekan tombol di bawah untuk memuat ulang layar ini.
      </Text>
      <Text style={crash.detail} numberOfLines={3}>
        {error.message}
      </Text>
      <Pressable onPress={retry} style={({ pressed }) => [crash.button, pressed && crash.pressed]}>
        <Text style={crash.buttonText}>Coba lagi / Try again</Text>
      </Pressable>
    </View>
  );
}

const crash = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Brand.warmWhite,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  title: { fontSize: 20, fontWeight: '800', color: Brand.charcoal, textAlign: 'center' },
  subtitle: { fontSize: 14, color: Brand.grey, textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 22, color: Brand.charcoal, textAlign: 'center' },
  detail: { fontSize: 12, color: Brand.grey, textAlign: 'center' },
  button: {
    marginTop: 8,
    backgroundColor: Brand.charcoal,
    borderRadius: 999,
    paddingHorizontal: 24,
    paddingVertical: 14,
  },
  pressed: { opacity: 0.8 },
  buttonText: { color: Brand.gold, fontSize: 15, fontWeight: '800' },
});

export default function RootLayout() {
  return (
    <ThemeProvider value={DefaultTheme}>
      <LanguageProvider>
        <AuthProvider>
          <AnimatedSplashOverlay />
          <RootStack />
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
