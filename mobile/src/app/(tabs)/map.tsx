import * as Location from 'expo-location';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DeparturePlan } from '@/components/departure-plan';
import { LeafletMap } from '@/components/map/leaflet-map';
import {
  STATUS_COLOR,
  type BusPosition,
  type BusStatus,
  type LatLng,
  type MapRoute,
  type Place,
  type Stop,
} from '@/components/map/map-html';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Brand, Spacing, routeColor } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/hooks/use-theme';
import {
  ApiError,
  getArrivals,
  getBusPositions,
  getMapRoutes,
  getThemePlaces,
} from '@/services/ApiService';

const THEMES = ['budaya', 'alam', 'kuliner', 'hiburan', 'belanja', 'minimarket', 'spbu', 'traffic'];
const POLL_MS = 5000; // posisi bus diperbarui tiap 5 detik
const BAR_HEIGHT = 52; // tinggi bilah atas
const BLUE = Brand.mustard;
const GREEN = Brand.charcoal;

type MapRouteInfo = MapRoute & Route;
type Route = { route_id: string; name: string; color: string; destination: string };
type Arrival = {
  bus_id: string;
  plate?: string;
  route_id: string;
  eta_minutes: number;
  destination: string;
  passengers: number;
  capacity: number;
  percent: number;
  status: BusStatus;
};

function errorMessage(e: unknown, fallback: string) {
  return e instanceof ApiError ? e.message : fallback;
}

function RouteBadge({ id, color }: { id: string; color: string }) {
  return (
    <View style={[styles.routeBadge, { backgroundColor: color }]}>
      <ThemedText style={styles.routeBadgeText}>{id}</ThemedText>
    </View>
  );
}

// Ikon target (tombol lokasi), dibuat dari View.
function TargetIcon({ color }: { color: string }) {
  return (
    <View style={styles.targetWrap}>
      <View style={[styles.tick, styles.tickTop, { backgroundColor: color }]} />
      <View style={[styles.tick, styles.tickBottom, { backgroundColor: color }]} />
      <View style={[styles.tick, styles.tickLeft, { backgroundColor: color }]} />
      <View style={[styles.tick, styles.tickRight, { backgroundColor: color }]} />
      <View style={[styles.targetRing, { borderColor: color }]}>
        <View style={[styles.targetDot, { backgroundColor: color }]} />
      </View>
    </View>
  );
}

// Satu baris di daftar "Bus arrival".
function ArrivalRow({ item, route }: { item: Arrival; route?: Route }) {
  const { t } = useLanguage();
  const color = STATUS_COLOR[item.status] ?? '#555';
  return (
    <View style={styles.arrivalRow}>
      <RouteBadge id={item.route_id} color={route?.color ?? '#555'} />
      <View style={styles.flex}>
        <ThemedText type="smallBold">{item.plate ?? item.bus_id}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t('map.destination', { d: item.destination })}
        </ThemedText>
        <View style={[styles.chip, { backgroundColor: color + '1A', borderColor: color }]}>
          <ThemedText style={[styles.chipText, { color }]}>
            {item.passengers}/{item.capacity} · {item.status}
          </ThemedText>
        </View>
      </View>
      <ThemedText type="smallBold" style={styles.eta}>
        {Math.round(item.eta_minutes) <= 0
          ? t('map.arrived')
          : t('map.minutes', { n: Math.round(item.eta_minutes) })}
      </ThemedText>
    </View>
  );
}

export default function MapScreen() {
  const colors = useTheme();
  const { t, tOr } = useLanguage();
  const { route: routeParam, theme: themeParam, ts } = useLocalSearchParams<{
    route?: string;
    theme?: string;
    ts?: string;
  }>();
  const insets = useSafeAreaInsets();
  // Tinggi area bawah yang tertutup tab bar (termasuk area aman iPhone).
  const bottomUi = insets.bottom + BottomTabInset;
  // Bilah atas diletakkan di bawah status bar (jam, sinyal, baterai).
  const barTop = insets.top + Spacing.two;
  const belowBar = barTop + BAR_HEIGHT + Spacing.two;

  const [mapRoutes, setMapRoutes] = useState<MapRouteInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selected, setSelected] = useState<string | null>(null); // null = semua rute
  const [pickerOpen, setPickerOpen] = useState(false);

  const [buses, setBuses] = useState<BusPosition[]>([]);
  const [busError, setBusError] = useState('');

  const [myLocation, setMyLocation] = useState<LatLng | null>(null);
  const [centerKey, setCenterKey] = useState(0);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState('');
  const watchRef = useRef<Location.LocationSubscription | null>(null);

  const [stop, setStop] = useState<Stop | null>(null);
  const [arrivals, setArrivals] = useState<Arrival[]>([]);
  const [arrLoading, setArrLoading] = useState(false);
  const [arrError, setArrError] = useState('');

  const routes = mapRoutes;
  // Peta tematik: tema terpilih, titiknya, dan titik yang sedang diketuk.
  const [theme, setTheme] = useState<string | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [loadedTheme, setLoadedTheme] = useState<string | null>(null); // tema yang datanya sudah selesai dimuat
  const [themeError, setThemeError] = useState('');
  const [placeSel, setPlaceSel] = useState<Place | null>(null);
  const themeLoading = theme !== null && loadedTheme !== theme;

  const selectedRoute = routes.find((r) => r.route_id === selected);

  // 1. Semua rute + halte + jalur sekaligus (satu panggilan).
  const loadRoutes = useCallback(() => {
    return getMapRoutes()
      .then((list: MapRouteInfo[]) => {
        // Warna rute mengikuti palet desain bis.in (rute baru tetap memakai warna server).
        setMapRoutes(list.map((r) => ({ ...r, color: routeColor(r.route_id, r.color) })));
        setLoadError('');
      })
      .catch((e: unknown) => setLoadError(errorMessage(e, t('map.routeError'))))
      .finally(() => setLoading(false));
  }, [t]);

  useEffect(() => {
    loadRoutes();
    // hanya sekali saat layar dibuka
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function retry() {
    setLoadError('');
    setLoading(true);
    loadRoutes();
  }

  // Kalau dibuka dari Beranda (ketuk kartu rute), langsung pilih rute itu.
  // 'ts' berubah tiap ketukan, jadi ketukan berulang pada rute yang sama tetap diproses.
  const requestKey = routeParam ? `${routeParam}|${ts ?? ''}` : '';
  const [appliedKey, setAppliedKey] = useState('');
  const themeKey = themeParam ? `${themeParam}|${ts ?? ''}` : '';
  const [appliedThemeKey, setAppliedThemeKey] = useState('');
  if (themeKey && themeKey !== appliedThemeKey) {
    setAppliedThemeKey(themeKey);
    setTheme(themeParam ?? null);
    setPlaceSel(null);
    setThemeError('');
  }
  if (requestKey && requestKey !== appliedKey && mapRoutes.length > 0) {
    setAppliedKey(requestKey);
    if (mapRoutes.some((r) => r.route_id === routeParam)) {
      setStop(null);
      setPickerOpen(false);
      setSelected(routeParam ?? null);
    }
  }

  // Memuat titik untuk tema terpilih (setState hanya di dalam then/catch).
  useEffect(() => {
    if (!theme) return;
    let active = true;
    getThemePlaces(theme, myLocation ?? {})
      .then((list: Place[]) => {
        if (!active) return;
        setPlaces(list);
        setThemeError('');
        setLoadedTheme(theme);
      })
      .catch((e: unknown) => {
        if (!active) return;
        setPlaces([]);
        setThemeError(errorMessage(e, t('map.themeError')));
        setLoadedTheme(theme);
      });
    return () => {
      active = false;
    };
    // pusat pencarian = lokasi saat tema dipilih, tidak dimuat ulang tiap lokasi bergeser
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  function chooseTheme(c: string | null) {
    setPickerOpen(false);
    setPlaceSel(null);
    setThemeError('');
    setTheme(c === theme ? null : c);
  }

  const handlePlacePress = useCallback(
    (placeId: string) => {
      const found = places.find((p) => p.id === placeId);
      if (!found) return;
      setStop(null);
      setPlaceSel(found);
    },
    [places],
  );

  // 2. Polling posisi bus tiap 5 detik (rute terpilih, atau semua rute).
  useEffect(() => {
    if (routes.length === 0) return;
    let active = true;
    const poll = () =>
      getBusPositions(selected)
        .then((list: BusPosition[]) => {
          if (!active) return;
          setBuses(list);
          setBusError('');
        })
        .catch((e: unknown) => active && setBusError(errorMessage(e, t('map.busError'))));
    poll();
    const timer = setInterval(poll, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routes, selected]);

  function chooseRoute(id: string | null) {
    setPickerOpen(false);
    if (id === selected) return;
    setStop(null);
    setBuses([]);
    setSelected(id);
  }

  // 3. Tombol lokasi: minta izin, ambil lokasi, lalu ikuti perubahan lokasi.
  async function handleLocate() {
    setPickerOpen(false);
    setLocError('');
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setLocError(t('map.locDenied'));
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setMyLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      setCenterKey((k) => k + 1);
      if (!watchRef.current) {
        watchRef.current = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, distanceInterval: 15 },
          (p) => setMyLocation({ lat: p.coords.latitude, lng: p.coords.longitude }),
        );
      }
    } catch {
      setLocError(t('map.locFail'));
    } finally {
      setLocating(false);
    }
  }

  // Berhenti mengikuti lokasi saat layar ditutup.
  useEffect(() => {
    return () => {
      watchRef.current?.remove();
      watchRef.current = null;
    };
  }, []);

  // 4. Halte diketuk -> buka bottom sheet.
  const handleStopPress = useCallback(
    (stopId: string) => {
      const found = mapRoutes.flatMap((r) => r.stops).find((s) => s.id === stopId);
      if (!found) return;
      setPickerOpen(false);
      setStop(found);
      setArrivals([]);
      setArrError('');
      setArrLoading(true);
    },
    [mapRoutes],
  );

  // 5. Selama bottom sheet terbuka, kedatangan ikut diperbarui tiap 5 detik.
  useEffect(() => {
    if (!stop) return;
    let active = true;
    const load = () =>
      getArrivals(stop.id)
        .then((list) => {
          if (!active) return;
          setArrivals(list);
          setArrError('');
        })
        .catch((e) => active && setArrError(errorMessage(e, t('map.arrivalError'))))
        .finally(() => active && setArrLoading(false));
    load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [stop, t]);

  // --- Tampilan ---
  if (loading) {
    return (
      <ThemedView style={[styles.flex, styles.center]}>
        <ActivityIndicator size="large" />
      </ThemedView>
    );
  }
  if (loadError) {
    return (
      <ThemedView style={[styles.flex, styles.center]}>
        <ThemedText style={styles.errorText}>{loadError}</ThemedText>
        <Pressable onPress={retry} style={styles.retry}>
          <ThemedText style={styles.retryText}>{t('common.retry')}</ThemedText>
        </Pressable>
      </ThemedView>
    );
  }
  if (mapRoutes.length === 0) {
    return (
      <ThemedView style={[styles.flex, styles.center]}>
        <ThemedText themeColor="textSecondary">{t('map.noRoutes')}</ThemedText>
      </ThemedView>
    );
  }

  const shownPlaces = theme && loadedTheme === theme ? places : [];
  const notice =
    themeError ||
    (theme && !themeLoading && shownPlaces.length === 0 ? t('map.noPlaces') : '') ||
    busError ||
    locError || (buses.length === 0 ? (selected ? t('map.noBusRoute') : t('map.noBusAny')) : '');

  return (
    <ThemedView style={styles.flex}>
      <View style={styles.flex}>
        <LeafletMap
          routes={mapRoutes}
          selectedRouteId={selected}
          buses={buses}
          myLocation={myLocation}
          centerKey={centerKey}
          onStopPress={handleStopPress}
          places={shownPlaces}
          onPlacePress={handlePlacePress}
          topInset={belowBar}
          bottomInset={bottomUi}
        />

        {/* Bilah atas ala MitraDarat: kotak "Select Route" + tombol lokasi */}
        <View style={[styles.topBar, { top: barTop }]}>
          <Pressable
            onPress={() => setPickerOpen((o) => !o)}
            style={[styles.card, styles.selector]}
            accessibilityRole="button"
            accessibilityLabel={t('map.selectRoute')}>
            <View style={styles.caret} />
            {selectedRoute ? (
              <>
                <RouteBadge id={selectedRoute.route_id} color={selectedRoute.color} />
                <ThemedText numberOfLines={1} style={[styles.flex, styles.selectorText]}>
                  {selectedRoute.name}
                </ThemedText>
              </>
            ) : (
              <ThemedText numberOfLines={1} style={[styles.flex, styles.placeholder]}>
                {t('map.selectRoute')}
              </ThemedText>
            )}
            <View style={[styles.chevron, pickerOpen ? styles.chevronUp : styles.chevronDown]} />
          </Pressable>
          <Pressable
            onPress={handleLocate}
            disabled={locating}
            style={[styles.card, styles.locate]}
            accessibilityRole="button"
            accessibilityLabel={t('map.myLocation')}>
            {locating ? <ActivityIndicator color={GREEN} /> : <TargetIcon color={GREEN} />}
          </Pressable>
        </View>

        {pickerOpen && (
          <View style={[styles.card, styles.dropdown, { top: belowBar }]}>
            <Pressable
              onPress={() => chooseRoute(null)}
              style={[styles.dropdownItem, selected === null && styles.dropdownActive]}>
              <View style={styles.allSwatch}>
                {routes.map((r) => (
                  <View key={r.route_id} style={[styles.swatchLine, { backgroundColor: r.color }]} />
                ))}
              </View>
              <ThemedText style={[styles.flex, styles.dropdownText]}>{t('map.allRoutes')}</ThemedText>
            </Pressable>
            {routes.map((r) => (
              <Pressable
                key={r.route_id}
                onPress={() => chooseRoute(r.route_id)}
                style={[styles.dropdownItem, r.route_id === selected && styles.dropdownActive]}>
                <RouteBadge id={r.route_id} color={r.color} />
                <View style={styles.flex}>
                  <ThemedText style={styles.dropdownText}>{r.name}</ThemedText>
                  <ThemedText style={styles.dropdownSub}>{t('map.destination', { d: r.destination })}</ThemedText>
                </View>
              </Pressable>
            ))}
          </View>
        )}

        {/* Pilihan tema (peta tematik) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[styles.themeBar, { top: belowBar - Spacing.one }]}
          contentContainerStyle={styles.themeRow}>
          {THEMES.map((c) => (
            <Pressable
              key={c}
              onPress={() => chooseTheme(c)}
              style={[styles.themeChip, c === theme && styles.themeChipActive]}>
              <ThemedText style={[styles.themeChipText, c === theme && styles.themeChipTextActive]}>
                {t(`category.${c}` as 'category.budaya')}
              </ThemedText>
            </Pressable>
          ))}
        </ScrollView>
        {themeLoading && (
          <View style={[styles.banner, styles.loadingBanner, { top: belowBar + 44 }]} pointerEvents="none">
            <ThemedText style={styles.loadingText}>{t('map.themeLoading')}</ThemedText>
          </View>
        )}

        {/* Pesan kecil di bawah bilah atas (tidak menutup peta) */}
        {!pickerOpen && !!notice && !themeLoading && (
          <View style={[styles.banner, { top: belowBar + 44 }]} pointerEvents="none">
            <ThemedText style={styles.bannerText}>{notice}</ThemedText>
          </View>
        )}

        {!stop && !pickerOpen && (
          <View style={[styles.hint, { bottom: bottomUi + Spacing.three }]} pointerEvents="none">
            <ThemedText type="small" style={styles.hintText}>
              {selected ? t('map.hintSelected') : t('map.hintAll')}
            </ThemedText>
          </View>
        )}

        {/* Kartu tempat (peta tematik) */}
        {placeSel && !stop && (
          <ThemedView style={[styles.sheet, { paddingBottom: bottomUi + Spacing.three }]}>
            <View style={styles.sheetHeader}>
              <View style={styles.flex}>
                <ThemedText type="smallBold">{placeSel.name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {tOr(`category.${placeSel.category}`, placeSel.category)}
                  {placeSel.distance_m != null
                    ? ` · ${t('map.placeAway', { d: placeSel.distance_m < 1000 ? `${placeSel.distance_m} m` : `${(placeSel.distance_m / 1000).toFixed(1)} km` })}`
                    : ''}
                </ThemedText>
              </View>
              <Pressable onPress={() => setPlaceSel(null)} hitSlop={12}>
                <ThemedText type="smallBold" style={styles.close}>
                  {t('map.close')}
                </ThemedText>
              </Pressable>
            </View>
          </ThemedView>
        )}

        {/* Bottom sheet "Bus arrival" */}
        {stop && (
          <ThemedView style={[styles.sheet, { paddingBottom: bottomUi + Spacing.three }]}>
            <View style={[styles.grabber, { backgroundColor: colors.backgroundSelected }]} />
            <View style={styles.sheetHeader}>
              <View style={styles.flex}>
                <ThemedText type="smallBold">{t('map.arrival')}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {stop.name}
                </ThemedText>
              </View>
              <Pressable onPress={() => setStop(null)} hitSlop={12}>
                <ThemedText type="smallBold" style={styles.close}>
                  {t('map.close')}
                </ThemedText>
              </Pressable>
            </View>

            {/* Kartu "Kapan harus berangkat?" (OnTime) di atas daftar kedatangan; ikut bergulir. */}
            <FlatList
              data={arrLoading || arrError ? [] : arrivals}
              keyExtractor={(a) => `${a.route_id}-${a.bus_id}`}
              ListHeaderComponent={
                <DeparturePlan
                  key={stop.id}
                  stopId={stop.id}
                  myLocation={myLocation}
                  colorOf={(id) => routes.find((r) => r.route_id === id)?.color ?? Brand.grey}
                />
              }
              renderItem={({ item }) => (
                <ArrivalRow item={item} route={routes.find((r) => r.route_id === item.route_id)} />
              )}
              ItemSeparatorComponent={() => (
                <View style={[styles.separator, { backgroundColor: colors.backgroundSelected }]} />
              )}
              ListEmptyComponent={
                arrLoading ? (
                  <ActivityIndicator style={styles.sheetState} />
                ) : arrError ? (
                  <ThemedText style={[styles.errorText, styles.sheetState]}>{arrError}</ThemedText>
                ) : (
                  <ThemedText themeColor="textSecondary" style={styles.sheetState}>
                    {t('map.noArrivals')}
                  </ThemedText>
                )
              }
            />
          </ThemedView>
        )}
      </View>
    </ThemedView>
  );
}

const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.12,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 2 },
  elevation: 4,
} as const;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  errorText: { color: '#B3261E', textAlign: 'center', paddingHorizontal: Spacing.four },
  retry: {
    backgroundColor: BLUE,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: Spacing.five,
  },
  retryText: { color: Brand.charcoal, fontWeight: 700 },

  // Bilah atas (kartu putih tetap putih walau mode gelap, seperti MitraDarat)
  topBar: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    height: BAR_HEIGHT,
    flexDirection: 'row',
    gap: Spacing.two,
  },
  card: { backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#EEEAE1', ...shadow },
  selector: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.three,
  },
  caret: { width: 2, height: 22, backgroundColor: BLUE, borderRadius: 1 },
  placeholder: { color: '#8A94A6', fontSize: 17, fontWeight: 500 },
  selectorText: { color: '#202124', fontSize: 15, fontWeight: 600 },
  // Chevron digambar dari dua sisi border yang diputar.
  chevron: {
    width: 9,
    height: 9,
    borderRightWidth: 2.5,
    borderBottomWidth: 2.5,
    borderColor: BLUE,
    marginHorizontal: Spacing.one,
  },
  chevronDown: { transform: [{ rotate: '45deg' }], marginTop: -4 },
  chevronUp: { transform: [{ rotate: '-135deg' }], marginTop: 4 },
  locate: { width: BAR_HEIGHT, alignItems: 'center', justifyContent: 'center' },

  targetWrap: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  targetRing: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetDot: { width: 8, height: 8, borderRadius: 4 },
  tick: { position: 'absolute', borderRadius: 1 },
  tickTop: { top: 0, width: 2.5, height: 6 },
  tickBottom: { bottom: 0, width: 2.5, height: 6 },
  tickLeft: { left: 0, width: 6, height: 2.5 },
  tickRight: { right: 0, width: 6, height: 2.5 },

  dropdown: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    paddingVertical: Spacing.one,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
  },
  dropdownActive: { backgroundColor: '#FBECC4' },
  dropdownText: { color: '#202124', fontSize: 15, fontWeight: 600 },
  dropdownSub: { color: '#5F6368', fontSize: 13, lineHeight: 18 },
  allSwatch: { width: 32, gap: 3 },
  swatchLine: { height: 4, borderRadius: 2 },

  themeBar: { position: 'absolute', left: 0, right: 0, height: 44 },
  themeRow: { paddingHorizontal: Spacing.three, gap: Spacing.two, alignItems: 'center' },
  themeChip: {
    backgroundColor: '#ffffff',
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 14,
    ...shadow,
  },
  themeChipActive: { backgroundColor: Brand.mustard, borderWidth: 1, borderColor: '#D69A13' },
  themeChipText: { color: Brand.charcoal, fontSize: 13, lineHeight: 18, fontWeight: 600 },
  themeChipTextActive: { color: Brand.charcoal, fontWeight: 800 },
  loadingBanner: { backgroundColor: '#FBECC4' },
  loadingText: { color: Brand.charcoal, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  banner: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    backgroundColor: '#FDECEA',
    borderRadius: 8,
    padding: Spacing.two,
  },
  bannerText: { color: '#B3261E', fontSize: 13, lineHeight: 18, textAlign: 'center' },
  hint: {
    position: 'absolute',
    alignSelf: 'center',
    borderRadius: 20,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    backgroundColor: 'rgba(32,33,36,0.85)',
  },
  hintText: { color: '#ffffff' },

  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '66%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.two,
    ...shadow,
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: Spacing.two },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.two },
  close: { color: Brand.grey },
  sheetState: { marginVertical: Spacing.four, textAlign: 'center' },
  arrivalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  routeBadge: {
    borderRadius: 6,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    minWidth: 32,
    alignItems: 'center',
  },
  routeBadgeText: { color: '#ffffff', fontWeight: 700, fontSize: 13, lineHeight: 18 },
  chip: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: Spacing.two,
    marginTop: Spacing.one,
  },
  chipText: { fontSize: 12, lineHeight: 18, fontWeight: 600 },
  eta: { fontSize: 16 },
  separator: { height: StyleSheet.hairlineWidth },
});
