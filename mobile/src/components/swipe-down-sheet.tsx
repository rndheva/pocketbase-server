import { useMemo, useState, type ReactNode } from 'react';
import { Animated, PanResponder, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

const CLOSE_DISTANCE = 90;
const CLOSE_SPEED = 0.8;

type Props = {
  onClose: () => void;
  header: ReactNode;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function SwipeDownSheet({ onClose, header, children, style }: Props) {
  const colors = useTheme();
  const [offset] = useState(() => new Animated.Value(0));

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_e, g) => offset.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_e, g) => {
          if (g.dy > CLOSE_DISTANCE || g.vy > CLOSE_SPEED) {
            Animated.timing(offset, { toValue: 800, duration: 180, useNativeDriver: true }).start(() => onClose());
          } else {
            Animated.spring(offset, { toValue: 0, useNativeDriver: true }).start();
          }
        },
        onPanResponderTerminate: () => Animated.spring(offset, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [offset, onClose],
  );

  return (
    <Animated.View
      style={[{ backgroundColor: colors.background }, style, { transform: [{ translateY: offset }] }]}>
      <View {...pan.panHandlers}>
        <View style={[styles.grabber, { backgroundColor: colors.backgroundSelected }]} />
        {header}
      </View>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, marginBottom: 10 },
});
