import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

const FADE_IN_MS = 600;
const HOLD_MS = 700;
const FADE_OUT_MS = 400;

// Branded startup overlay. Keep it deliberately quiet so it matches the app's
// warm-white / charcoal / mustard identity instead of the Expo starter screen.
export function AnimatedSplashOverlay() {
  const [visible, setVisible] = useState(true);
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  const overlayOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const animation = Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: FADE_IN_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 6,
          tension: 70,
          useNativeDriver: true,
        }),
      ]),
      Animated.delay(HOLD_MS),
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: FADE_OUT_MS,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]);
    animation.start(({ finished }) => {
      if (finished) setVisible(false);
    });
    return () => animation.stop();
  }, [logoOpacity, logoScale, overlayOpacity]);

  if (!visible) return null;

  return (
    <Animated.View
      onLayout={() => {
        SplashScreen.hideAsync();
      }}
      style={[styles.splashOverlay, { opacity: overlayOpacity }]}>
      <Animated.View style={{ opacity: logoOpacity, transform: [{ scale: logoScale }] }}>
        <Image
          source={require('@/assets/images/splash-icon.png')}
          style={styles.splashImage}
          contentFit="contain"
          accessibilityLabel="bis.in"
        />
      </Animated.View>
    </Animated.View>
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
