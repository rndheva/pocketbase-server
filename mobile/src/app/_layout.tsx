import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { LanguageProvider } from '@/context/LanguageContext';

SplashScreen.preventAutoHideAsync();

// Stack utama. Layar dilindungi sesuai status login:
// - belum login -> hanya bisa membuka "login"
// - sudah login -> hanya bisa membuka "(tabs)"
// Saat status berubah, Expo Router otomatis memindahkan pengguna.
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
