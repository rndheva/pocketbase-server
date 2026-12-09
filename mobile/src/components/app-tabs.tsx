import { Tabs } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/tabs';

import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';

const TAB_META = {
  index: { label: 'tab.home', icon: require('@/assets/images/tabIcons/home.png') },
  map: { label: 'tab.map', icon: require('@/assets/images/tabIcons/map.png') },
  analytics: { label: 'tab.analytics', icon: require('@/assets/images/tabIcons/analytics.png') },
  simulator: { label: 'tab.simulator', icon: require('@/assets/images/tabIcons/simulator.png') },
  account: { label: 'tab.account', icon: require('@/assets/images/tabIcons/account.png') },
} as const;

// Tab bar melayang. Cara pindah tab mengikuti tab bar bawaan expo-router versi ini
// (emitter + navigateToTab), bukan 'navigation'.
function FloatingTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { user } = useAuth();
  const visibleRoutes = state.routes.filter(
    (route) => user?.role === 'operator' || (route.name !== 'analytics' && route.name !== 'simulator'),
  );

  return (
    <View pointerEvents="box-none" style={[styles.barPosition, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <View style={styles.bar}>
        {visibleRoutes.map((route) => {
          const meta = TAB_META[route.name as keyof typeof TAB_META];
          if (!meta) return null;
          const index = state.routes.findIndex((item) => item.key === route.key);
          const focused = state.index === index;
          const color = focused ? Brand.charcoal : Brand.grey;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          const onLongPress = () => emitter.emit({ type: 'tabLongPress', target: route.key });

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={focused ? { selected: true } : {}}
              accessibilityLabel={descriptors[route.key]?.options.tabBarAccessibilityLabel}
              onPress={onPress}
              onLongPress={onLongPress}
              style={({ pressed }) => [styles.tab, focused && styles.tabActive, pressed && styles.tabPressed]}>
              <Image source={meta.icon} style={[styles.icon, { tintColor: color }]} resizeMode="contain" />
              <Text style={[styles.label, { color }, focused && styles.labelActive]}>{t(meta.label as never)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function AppTabs() {
  const { user } = useAuth();
  const isOperator = user?.role === 'operator';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: Brand.warmWhite },
      }}
      tabBar={(props) => <FloatingTabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="map" />
      <Tabs.Screen name="analytics" options={{ href: isOperator ? undefined : null }} />
      <Tabs.Screen name="simulator" options={{ href: isOperator ? undefined : null }} />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  barPosition: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
  },
  bar: {
    width: '100%',
    maxWidth: MaxContentWidth,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 7,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E9DFC8',
    borderRadius: 24,
    shadowColor: '#24272B',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 7 },
    elevation: 10,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 56,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 3,
    paddingVertical: 5,
  },
  tabActive: { backgroundColor: '#FBECC4', borderWidth: 1, borderColor: '#F0D58C' },
  tabPressed: { opacity: 0.72, transform: [{ scale: 0.97 }] },
  icon: { width: 21, height: 21 },
  label: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
  labelActive: { fontWeight: '800' },
});
