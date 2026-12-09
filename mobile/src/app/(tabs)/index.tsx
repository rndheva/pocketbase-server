import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, getAttractions, getRoutes } from '@/services/ApiService';

// Jenis bus = daftar rute. Data bus tidak ditampilkan di sini; ketuk rute untuk melihatnya di Peta.
type RouteItem = { route_id: string; name: string; color: string; wilayah: string };
type Attraction = { id: string; name: string; category: string; distance_m: number };

// Tema untuk peta tematik. Filternya baru aktif di tab Peta (langkah berikutnya).
const THEMES = ['budaya', 'alam', 'kuliner', 'hiburan', 'belanja', 'minimarket', 'spbu', 'traffic'];

function formatDistance(meters: number) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

function errorText(e: unknown, fallback: string) {
  return e instanceof ApiError ? e.message : fallback;
}

function RouteCard({ route }: { route: RouteItem }) {
  const { t, tOr } = useLanguage();
  const router = useRouter();

  // Buka tab Peta dengan rute ini sudah terpilih. 'ts' membuat ketukan berulang tetap terbaca.
  function openOnMap() {
    router.navigate({ pathname: '/map', params: { route: route.route_id, ts: String(Date.now()) } });
  }

  return (
    <Pressable onPress={openOnMap} accessibilityRole="button">
      <ThemedView type="backgroundElement" style={[styles.card, styles.routeHead]}>
        <View style={[styles.codeBadge, { backgroundColor: route.color }]}>
          <ThemedText type="smallBold" style={styles.codeText}>
            {route.route_id}
          </ThemedText>
        </View>
        <View style={styles.flex}>
          <ThemedText type="smallBold">{route.name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {tOr(`region.${route.wilayah}`, route.wilayah)}
          </ThemedText>
        </View>
        <ThemedText type="smallBold" style={styles.viewMap}>
          {t('home.viewOnMap')}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

function AttractionCard({ place }: { place: Attraction }) {
  const { t, tOr } = useLanguage();
  return (
    <ThemedView type="backgroundElement" style={styles.placeCard}>
      <ThemedText type="smallBold" numberOfLines={2}>
        {place.name}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {tOr(`category.${place.category}`, place.category)}
      </ThemedText>
      <ThemedText type="small">{t('home.away', { d: formatDistance(place.distance_m) })}</ThemedText>
    </ThemedView>
  );
}

export default function HomeScreen() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const theme = useTheme();
  const router = useRouter();

  const [routes, setRoutes] = useState<RouteItem[]>([]);
  const [busLoading, setBusLoading] = useState(true);
  const [busError, setBusError] = useState('');

  const [places, setPlaces] = useState<Attraction[]>([]);
  const [placesLoading, setPlacesLoading] = useState(true);
  const [placesError, setPlacesError] = useState('');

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
      setPlaces(await getAttractions());
      setPlacesError('');
    } catch (e) {
      setPlacesError(errorText(e, t('common.loadError')));
    } finally {
      setPlacesLoading(false);
    }
  }, [t]);

  // Daftar rute cukup diambil sekali setiap Beranda dibuka.
  useFocusEffect(
    useCallback(() => {
      loadBuses();
    }, [loadBuses]),
  );

  // Atraksi cukup diambil sekali setiap Beranda dibuka (tidak perlu diulang tiap 5 detik).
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

  const retryButton = (onPress: () => void) => (
    <Pressable onPress={onPress} style={styles.retry}>
      <ThemedText style={styles.retryText}>{t('common.retry')}</ThemedText>
    </Pressable>
  );

  return (
    <ThemedView style={styles.flex}>
      <SafeAreaView style={styles.flex}>
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}>
          <View style={styles.header}>
            <ThemedText type="subtitle" style={styles.flex} numberOfLines={1}>
              {t('home.greeting', { name: user?.name ?? '' })}
            </ThemedText>
          </View>

          {/* 1. Jenis bus: daftar rute; ketuk untuk membuka Peta dengan rute itu terpilih */}
          <View style={styles.section}>
            <ThemedText style={styles.sectionTitle}>{t('home.busTypes')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {t('home.busTypes.sub')}
            </ThemedText>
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
              routes.map((r) => <RouteCard key={r.route_id} route={r} />)
            )}
          </View>

          {/* 2. Atraksi sekitar (nanti dari DELIGHT Travel) */}
          <View style={styles.section}>
            <ThemedText style={styles.sectionTitle}>{t('home.attractions')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {t('home.attractions.sub')}
            </ThemedText>
            {placesLoading ? (
              <ActivityIndicator style={styles.loader} />
            ) : placesError ? (
              <View style={styles.center}>
                <ThemedText style={styles.errorText}>{placesError}</ThemedText>
                {retryButton(retryPlaces)}
              </View>
            ) : places.length === 0 ? (
              <ThemedText themeColor="textSecondary">{t('home.attractions.empty')}</ThemedText>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.placeRow}>
                {places.map((p) => (
                  <AttractionCard key={p.id} place={p} />
                ))}
              </ScrollView>
            )}
          </View>

          {/* 3. Peta tematik: pilih tema, lalu buka tab Peta */}
          <View style={styles.section}>
            <ThemedText style={styles.sectionTitle}>{t('home.themeMap')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {t('home.themeMap.sub')}
            </ThemedText>
            <View style={styles.chipRow}>
              {THEMES.map((theme_) => (
                <Pressable
                  key={theme_}
                  onPress={() => router.push('/map')}
                  style={[styles.chip, { backgroundColor: theme.backgroundSelected }]}>
                  <ThemedText type="small">{t(`category.${theme_}` as 'category.budaya')}</ThemedText>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={() => router.push('/map')} style={styles.openMap}>
              <ThemedText style={styles.retryText}>{t('home.openMap')}</ThemedText>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  section: { gap: Spacing.two },
  sectionTitle: { fontSize: 20, lineHeight: 28, fontWeight: 700 },
  loader: { marginVertical: Spacing.three },
  center: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.three },
  errorText: { color: '#B3261E', textAlign: 'center' },
  retry: {
    backgroundColor: '#1E6FE8',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: Spacing.five,
  },
  retryText: { color: '#ffffff', fontWeight: 700 },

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
  viewMap: { color: '#1E6FE8' },

  placeRow: { gap: Spacing.three },
  placeCard: { width: 160, borderRadius: 12, padding: Spacing.three, gap: Spacing.one },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  openMap: {
    backgroundColor: '#1E6FE8',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
});
