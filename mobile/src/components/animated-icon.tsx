import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

const HOLD_MS = 1400;
const FADE_OUT_MS = 450;
const ZOOM_MS = HOLD_MS + FADE_OUT_MS;

export function AnimatedSplashOverlay() {
  const [visible, setVisible] = useState(true);
  const [anim] = useState(() => ({ overlay: new Animated.Value(1), zoom: new Animated.Value(0) }));
  const started = useRef(false);

  if (!visible) return null;

  function start() {
    if (started.current) return;
    started.current = true;
    SplashScreen.hideAsync()
      .catch(() => {})
      .finally(() => {
        Animated.timing(anim.zoom, {
          toValue: 1,
          duration: ZOOM_MS,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }).start();
        Animated.sequence([
          Animated.delay(HOLD_MS),
          Animated.timing(anim.overlay, {
            toValue: 0,
            duration: FADE_OUT_MS,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
        ]).start(({ finished }) => {
          if (finished) setVisible(false);
        });
      });
  }

  const scale = anim.zoom.interpolate({ inputRange: [0, 1], outputRange: [1.06, 1] });

  return (
    <Animated.View pointerEvents="none" style={[styles.splashOverlay, { opacity: anim.overlay }]}>
      <Animated.View style={[styles.splashFill, { transform: [{ scale }] }]}>
        <Image
          source={require('@/assets/images/splash-bg.png')}
          style={styles.splashFill}
          contentFit="cover"
          onLoad={start}
          onError={start}
          accessibilityLabel="bis.in"
        />
      </Animated.View>
    </Animated.View>
  );
}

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
    zIndex: 1000,
  },
  splashFill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  iconContainer: { alignItems: 'center', justifyContent: 'center', width: 128, height: 128 },
  iconImage: { width: 112, height: 112 },
});
