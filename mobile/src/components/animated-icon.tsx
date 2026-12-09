import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

// Branded startup overlay. Keep it deliberately quiet so it matches the app's
// warm-white / charcoal / mustard identity instead of the Expo starter screen.
export function AnimatedSplashOverlay() {
  const [visible, setVisible] = useState(true);
  if (!visible) return null;

  return (
    <View
      onLayout={() => {
        SplashScreen.hideAsync().finally(() => setVisible(false));
      }}
      style={styles.splashOverlay}>
      <Image
        source={require('@/assets/images/splash-icon.png')}
        style={styles.splashImage}
        contentFit="contain"
        accessibilityLabel="bis.in"
      />
    </View>
  );
}

// Retained for compatibility with any screen that imports the old component.
export function AnimatedIcon() {
  return (
    <View style={styles.iconContainer}>
      <Image source={require('@/assets/images/icon.png')} style={styles.iconImage} contentFit="contain" />
    </View>
  );
}

const styles = StyleSheet.create({
  splashOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#F7F3E9',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  splashImage: { width: 148, height: 148 },
  iconContainer: { alignItems: 'center', justifyContent: 'center', width: 128, height: 128 },
  iconImage: { width: 112, height: 112 },
});
