import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Brand, MaxContentWidth, Spacing, routeColor } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, getAttractions, getRoutes } from '@/services/ApiService';

type RouteItem = { route_id: string; name: string; color: string; wilayah: string };
type Attraction = {
  id: string;
  name: string;
  category: string;
  distance_m: number;
  lat: number;
  lng: number;
  nearest_stop?: string | null;
};

const ATTRACTION_CATEGORIES = [null, 'budaya', 'alam', 'kuliner', 'hiburan', 'belanja'] as const;

const THEMES = ['budaya', 'alam', 'kuliner', 'hiburan', 'belanja', 'minimarket', 'spbu'];

function formatDistance(meters: number) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

function errorText(e: unknown, fallback: string) {
  return e instanceof ApiError ? e.message : fallback;
}

function RouteTile({ route }: { route: RouteItem }) {
  const router = useRouter();
  const { t } = useLanguage();

  function openOnMap() {
    router.push({ pathname: '/route-detail', params: { route: route.route_id } });
  }

  return (
    <Pressable
      onPress={openOnMap}
      accessibilityRole="button"
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
      <ThemedView type="backgroundElement" style={styles.tileInner}>
        <View style={[styles.tileBadge, { backgroundColor: routeColor(route.route_id, route.color) }]}>
          <ThemedText style={styles.tileCode}>{route.route_id}</ThemedText>
        </View>
        <View style={styles.flex}>
          <ThemedText style={styles.tileName} numberOfLines={2}>
            {route.name}
          </ThemedText>
          <ThemedText style={styles.tileSub} themeColor="textSecondary">
            {t('home.corridor', { r: route.route_id })}
          </ThemedText>
        </View>
        <ThemedText style={styles.tileArrow}>›</ThemedText>
      </ThemedView>
    </Pressable>
  );
}

function AttractionCard({ place, onPress }: { place: Attraction; onPress: () => void }) {
  const { t, tOr } = useLanguage();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => pressed && styles.pressed}>
    <ThemedView type="backgroundElement" style={styles.placeCard}>
      <ThemedText type="smallBold" numberOfLines={2}>
        {place.name}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {tOr(`category.${place.category}`, place.category)}
      </ThemedText>
      <ThemedText type="small">{t('home.away', { d: formatDistance(place.distance_m) })}</ThemedText>
      {!!place.nearest_stop && (
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
          {t('home.nearStop', { s: place.nearest_stop })}
        </ThemedText>
      )}
      <ThemedText type="small" style={styles.placeLink}>
        {t('home.viewOnMap')}
      </ThemedText>
    </ThemedView>
    </Pressable>
  );
}

export default function HomeScreen() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [routes, setRoutes] = useState<RouteItem[]>([]);
  const [busLoading, setBusLoading] = useState(true);
  const [busError, setBusError] = useState('');

  const [category, setCategory] = useState<string | null>(null);
  const [places, setPlaces] = useState<Attraction[]>([]);
  const [placesLoading, setPlacesLoading] = useState(true);
  const [placesError, setPlacesError] = useState('');
  const [needLocation, setNeedLocation] = useState(false);
  const [locationBlocked, setLocationBlocked] = useState(false);

  const [refreshing, setRefreshing] = useState(false);

  const loadBuses = useCallback(async () => {
    try {
      setRoutes(await getRoutes());
      setBusError('');
    } catch (e) {
      setBusError(errorText(e, t('common.loadError')));
    } finally {
      setBusLoading(false);
    }
  }, [t]);

  const loadPlaces = useCallback(async () => {
    try {
      let perm = await Location.getForegroundPermissionsAsync();
      if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setPlaces([]);
        setNeedLocation(true);
        setLocationBlocked(!perm.canAskAgain);
        setPlacesError('');
        return;
      }
      setNeedLocation(false);
      const pos =
        (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60 * 1000 })) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setPlaces(await getAttractions({ ...coords, category }));
      setPlacesError('');
    } catch (e) {
      setPlacesError(errorText(e, t('common.loadError')));
    } finally {
      setPlacesLoading(false);
    }
  }, [t, category]);

  useFocusEffect(
    useCallback(() => {
      loadBuses();
    }, [loadBuses]),
  );

  useFocusEffect(
    useCallback(() => {
      loadPlaces();
    }, [loadPlaces]),
  );

  async function handleRefresh() {
    setRefreshing(true);
    await Promise.all([loadBuses(), loadPlaces()]);
    setRefreshing(false);
  }

  function retryBuses() {
    setBusError('');
    setBusLoading(true);
    loadBuses();
  }

  function retryPlaces() {
    setPlacesError('');
    setPlacesLoading(true);
    loadPlaces();
  }

  function allowLocation() {
    if (locationBlocked) Linking.openSettings();
    else retryPlaces();
  }

  const retryButton = (onPress: () => void) => (
    <Pressable onPress={onPress} style={styles.retry}>
      <ThemedText style={styles.retryText}>{t('common.retry')}</ThemedText>
    </Pressable>
  );

  return (
    <ThemedView style={styles.flex}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}>
        <View style={[styles.content, { paddingTop: insets.top + Spacing.two }]}>
          <View style={styles.topbar}>
            <View style={styles.wordmark}>
              <View style={styles.mark}>
                <ThemedText style={styles.markText}>b.</ThemedText>
              </View>
              <ThemedText style={styles.wordmarkText}>bis.in</ThemedText>
            </View>
            <ThemedView type="backgroundElement" style={styles.city}>
              <View style={styles.liveDot} />
              <ThemedText style={styles.cityText}>{t('home.city')}</ThemedText>
            </ThemedView>
          </View>

          <View style={styles.hero}>
            <View pointerEvents="none" style={styles.heroGlow} />
            <ThemedText style={[styles.eyebrow, styles.heroEyebrow]}>{t('home.eyebrow')}</ThemedText>
            <ThemedText style={styles.heroTitle}>{t('home.heroTitle')}</ThemedText>
            <ThemedText style={styles.heroSub}>
              {t('home.greeting', { name: user?.name ?? '' })}. {t('home.heroSub')}
            </ThemedText>
            <Image
              source={require('@/assets/images/bisin/bus-hero.png')}
              style={styles.heroBus}
              contentFit="contain"
              accessibilityLabel="Bus kota bis.in berwarna mustard"
            />
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <View style={styles.flex}>
                <ThemedText style={styles.eyebrow}>{t('home.routesEyebrow')}</ThemedText>
                <ThemedText style={styles.sectionTitle}>{t('home.busTypes')}</ThemedText>
              </View>
              <Pressable onPress={() => router.navigate('/map')} hitSlop={8}>
                <ThemedText style={styles.linkText}>{t('home.seeMap')}</ThemedText>
              </Pressable>
            </View>
            {busLoading ? (
              <ActivityIndicator style={styles.loader} />
            ) : busError && routes.length === 0 ? (
              <View style={styles.center}>
                <ThemedText style={styles.errorText}>{busError}</ThemedText>
                {retryButton(retryBuses)}
              </View>
            ) : routes.length === 0 ? (
              <ThemedText themeColor="textSecondary">{t('home.noRoutes')}</ThemedText>
            ) : (
              <View style={styles.grid}>
                {routes.map((r) => (
                  <RouteTile key={r.route_id} route={r} />
                ))}
              </View>
            )}
          </View>

          <View style={styles.discover}>
            <View style={styles.flex}>
              <ThemedText style={[styles.eyebrow, styles.discoverEyebrow]}>
                {t('home.discoverEyebrow')}
              </ThemedText>
              <ThemedText style={styles.discoverTitle}>{t('home.discoverTitle')}</ThemedText>
              <ThemedText style={styles.discoverSub}>{t('home.discoverSub')}</ThemedText>
              <Pressable onPress={() => router.navigate('/map')} style={styles.darkBtn}>
                <ThemedText style={styles.darkBtnText}>{t('home.discoverBtn')}</ThemedText>
              </Pressable>
            </View>
            <Image
              source={require('@/assets/images/bisin/bandung-skyline.svg')}
              style={styles.skyline}
              contentFit="contain"
            />
          </View>

          <View style={styles.section}>
            <ThemedText style={styles.sectionTitle}>{t('home.attractions')}</ThemedText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.placeRow}>
              {ATTRACTION_CATEGORIES.map((c) => (
                <Pressable
                  key={c ?? 'all'}
                  onPress={() => {
                    setPlacesLoading(true);
                    setCategory(c);
                  }}
                  style={[styles.chip, { backgroundColor: c === category ? Brand.mustard : theme.backgroundSelected }]}>
                  <ThemedText type="small" style={c === category ? styles.retryText : undefined}>
                    {t(`category.${c ?? 'all'}` as 'category.all')}
                  </ThemedText>
                </Pressable>
              ))}
            </ScrollView>
            {placesLoading ? (
              <ActivityIndicator style={styles.loader} />
            ) : placesError ? (
              <View style={styles.center}>
                <ThemedText style={styles.errorText}>{placesError}</ThemedText>
                {retryButton(retryPlaces)}
              </View>
            ) : needLocation ? (
              <View style={styles.center}>
                <ThemedText themeColor="textSecondary">{t('home.needLoc')}</ThemedText>
                <Pressable onPress={allowLocation} style={styles.retry}>
                  <ThemedText style={styles.retryText}>
                    {locationBlocked ? t('home.openSettings') : t('home.allowLoc')}
                  </ThemedText>
                </Pressable>
              </View>
            ) : places.length === 0 ? (
              <ThemedText themeColor="textSecondary">{t('home.attractions.empty')}</ThemedText>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.placeRow}>
                {places.map((p) => (
                  <AttractionCard
                    key={p.id}
                    place={p}
                    onPress={() =>
                      router.navigate({
                        pathname: '/map',
                        params: {
                          placeId: p.id,
                          placeName: p.name,
                          placeCategory: p.category,
                          placeLat: String(p.lat),
                          placeLng: String(p.lng),
                          placeDistance: String(p.distance_m),
                          ts: String(Date.now()),
                        },
                      })
                    }
                  />
                ))}
              </ScrollView>
            )}
            <ThemedText themeColor="textSecondary" style={styles.credit}>
              © OpenStreetMap
            </ThemedText>
          </View>

          <View style={styles.section}>
            <ThemedText style={styles.sectionTitle}>{t('home.themeMap')}</ThemedText>
            <View style={styles.chipRow}>
              {THEMES.map((theme_) => (
                <Pressable
                  key={theme_}
                  onPress={() =>
                    router.navigate({ pathname: '/map', params: { theme: theme_, ts: String(Date.now()) } })
                  }
                  style={[styles.chip, { backgroundColor: theme.backgroundSelected }]}>
                  <ThemedText type="small">{t(`category.${theme_}` as 'category.budaya')}</ThemedText>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={() => router.push('/map')} style={styles.openMap}>
              <ThemedText style={styles.retryText}>{t('home.openMap')}</ThemedText>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingBottom: BottomTabInset + Spacing.four },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64 },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  mark: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: Brand.charcoal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markText: { color: Brand.warmWhite, fontSize: 19, lineHeight: 24, fontWeight: 800 },
  wordmarkText: { fontSize: 25, lineHeight: 30, fontWeight: 800, letterSpacing: -1.2 },
  city: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 13,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#39845E' },
  cityText: { fontSize: 13, lineHeight: 18, fontWeight: 700 },
  eyebrow: { fontSize: 11, lineHeight: 15, letterSpacing: 1.6, fontWeight: 900, color: Brand.grey },
  hero: {
    position: 'relative',
    backgroundColor: Brand.charcoal,
    borderRadius: 30,
    paddingTop: 26,
    paddingHorizontal: Spacing.four,
    paddingBottom: 0,
    minHeight: 360,
    overflow: 'hidden',
  },
  heroGlow: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    right: 22,
    bottom: 26,
    backgroundColor: Brand.mustard,
    opacity: 0.13,
  },
  heroEyebrow: { color: Brand.gold, marginBottom: Spacing.two },
  heroTitle: { color: Brand.warmWhite, fontSize: 38, lineHeight: 42, fontWeight: 900, letterSpacing: -1.5, maxWidth: 280 },
  heroSub: { color: '#D1D0C9', fontSize: 13, lineHeight: 20, marginTop: Spacing.two, maxWidth: 260 },
  heroBus: { width: '108%', height: 205, alignSelf: 'center', marginTop: 2, marginBottom: -4 },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end' },
  linkText: { color: Brand.goldText, fontWeight: 700, fontSize: 12, lineHeight: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 },
  tile: { width: '50%', padding: 5 },
  tileInner: {
    borderRadius: 20,
    paddingVertical: 17,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 84,
    borderWidth: 1,
    borderColor: '#EEE9DE',
    shadowColor: '#4A3A17', shadowOpacity: 0.045, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 2,
  },
  tileBadge: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  tileCode: { color: '#ffffff', fontSize: 16, lineHeight: 20, fontWeight: 800 },
  tileName: { fontSize: 13, lineHeight: 18, fontWeight: 800 },
  tileSub: { fontSize: 10, lineHeight: 14, marginTop: 2 },
  tileArrow: { fontSize: 21, lineHeight: 24, color: '#AAAAAA' },
  discover: {
    backgroundColor: Brand.gold,
    borderRadius: 26,
    padding: Spacing.four,
    borderWidth: 1,
    borderColor: '#E0AE2E',
    flexDirection: 'row',
    overflow: 'hidden',
  },
  discoverEyebrow: { color: '#65552C', marginBottom: Spacing.two },
  discoverTitle: { color: Brand.charcoal, fontSize: 23, lineHeight: 27, fontWeight: 900, letterSpacing: -0.65 },
  discoverSub: { color: '#625B48', fontSize: 12, lineHeight: 17, marginTop: Spacing.one, maxWidth: 220 },
  darkBtn: {
    alignSelf: 'flex-start',
    backgroundColor: Brand.charcoal,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 13,
    marginTop: Spacing.three,
  },
  darkBtnText: { color: '#ffffff', fontSize: 12, lineHeight: 16, fontWeight: 700 },
  skyline: { width: 120, alignSelf: 'stretch', opacity: 0.8 },
  content: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
    gap: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  section: { gap: Spacing.two },
  sectionTitle: { fontSize: 21, lineHeight: 28, fontWeight: 800, letterSpacing: -0.45 },
  loader: { marginVertical: Spacing.three },
  center: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.three },
  errorText: { color: '#B3261E', textAlign: 'center' },
  retry: {
    backgroundColor: Brand.mustard,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: Spacing.five,
  },
  retryText: { color: Brand.charcoal, fontWeight: 700 },

  card: { borderRadius: 12, padding: Spacing.three, gap: Spacing.two },
  routeHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  codeBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeText: { color: '#ffffff' },

  placeRow: { gap: Spacing.three },
  placeLink: { color: Brand.goldText, fontWeight: '800' },
  credit: { fontSize: 10, lineHeight: 14 },
  placeCard: { width: 176, minHeight: 112, borderRadius: 20, padding: Spacing.three, gap: Spacing.two, borderWidth: 1, borderColor: '#EEE5D3', shadowColor: '#4A3A17', shadowOpacity: 0.04, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 1 },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  openMap: {
    backgroundColor: Brand.mustard,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
});
