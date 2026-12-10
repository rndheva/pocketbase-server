import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DeparturePlan } from '@/components/departure-plan';
import { LeafletMap } from '@/components/map/leaflet-map';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, routeColor } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { ApiError, getBusPositions, getMapRoutes } from '@/services/ApiService';
import type { BusPosition, MapRoute } from '@/components/map/map-html';

type RouteDetail = MapRoute & { name?: string; destination?: string };

export default function RouteDetailScreen() {
  const { route } = useLocalSearchParams<{ route: string }>();
  const router = useRouter();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const [routes, setRoutes] = useState<RouteDetail[]>([]);
  const [buses, setBuses] = useState<BusPosition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stopId, setStopId] = useState<string | null>(null); // halte tujuan untuk kartu OnTime

  // Ambil semua rute (untuk peta kecil) + bus di rute ini. State hanya diubah di then/catch.
  const fetchDetail = useCallback(
    () =>
      Promise.all([getMapRoutes(), getBusPositions(route ?? null)]).then(
        ([routeData, busData]: [RouteDetail[], BusPosition[]]) => ({
          // Warna rute mengikuti palet bis.in (sama seperti di tab Peta).
          routes: routeData.map((r) => ({ ...r, color: routeColor(r.route_id, r.color) })),
          buses: busData,
        }),
      ),
    [route],
  );

  useEffect(() => {
    let active = true;
    fetchDetail()
      .then((d) => {
        if (!active) return;
        setRoutes(d.routes);
        setBuses(d.buses);
        setError('');
      })
      .catch((e: unknown) => active && setError(e instanceof ApiError ? e.message : t('route.loadError')))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [fetchDetail, t]);

  function load() {
    setError('');
    setLoading(true);
    fetchDetail()
      .then((d) => {
        setRoutes(d.routes);
        setBuses(d.buses);
      })
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : t('route.loadError')))
      .finally(() => setLoading(false));
  }

  const item = useMemo(() => routes.find((r) => r.route_id === route), [routes, route]);
  const color = routeColor(route ?? '', item?.color ?? Brand.mustard);
  const chosenStop = item?.stops.find((s) => s.id === stopId) ?? null;

  return (
    <ThemedView style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 28 }]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.back} accessibilityRole="button" accessibilityLabel={t('route.back')}><ThemedText style={styles.backText}>‹</ThemedText></Pressable>
          <ThemedText style={styles.headerTitle}>{t('route.title')}</ThemedText>
          <View style={{ width: 42 }} />
        </View>

        {loading ? <ActivityIndicator style={{ marginTop: 40 }} /> : error ? (
          <View style={styles.empty}><ThemedText>{error}</ThemedText><Pressable onPress={load}><ThemedText style={styles.link}>{t('common.retry')}</ThemedText></Pressable></View>
        ) : !item ? <View style={styles.empty}><ThemedText>{t('route.notFound')}</ThemedText></View> : <>
          <View style={styles.routeCard}>
            <View style={[styles.routeBadge, { backgroundColor: color }]}><ThemedText style={styles.routeBadgeText}>{item.route_id}</ThemedText></View>
            <View style={styles.flex}>
              <ThemedText style={styles.routeName}>{item.name ?? t('route.fallbackName', { r: item.route_id })}</ThemedText>
              <ThemedText style={styles.muted}>{item.destination ?? item.stops[item.stops.length - 1]?.name ?? t('route.fallbackDest')}</ThemedText>
            </View>
            <View style={styles.livePill}><View style={styles.liveDot}/><ThemedText style={styles.liveText}>{t('route.active')}</ThemedText></View>
          </View>

          <View style={styles.mapPreview}>
            <LeafletMap routes={routes} selectedRouteId={item.route_id} buses={buses} myLocation={null} centerKey={0}
              onStopPress={() => {}} places={[]} onPlacePress={() => {}} topInset={0} bottomInset={0} />
            <View pointerEvents="none" style={styles.mapCaption}><ThemedText style={styles.mapCaptionText}>{t('route.mapCaption')}</ThemedText></View>
          </View>

          <View style={styles.sectionHead}><ThemedText style={styles.sectionTitle}>{t('route.buses')}</ThemedText><ThemedText style={styles.muted}>{t('route.busesCount', { n: buses.length })}</ThemedText></View>
          {buses.length ? buses.slice(0, 4).map((bus) => (
            <View key={bus.bus_id} style={styles.busCard}>
              <View style={styles.busIcon}><ThemedText style={styles.busIconText}>▰</ThemedText></View>
              <View style={styles.flex}><ThemedText style={styles.busName}>{bus.plate ?? bus.bus_id}</ThemedText><ThemedText style={styles.muted}>{t('route.occupancy', { p: bus.passengers, c: bus.capacity })}</ThemedText></View>
              <View style={[styles.occupancyDot, { backgroundColor: bus.capacity > 0 && bus.passengers / bus.capacity >= 0.9 ? '#C65B3B' : '#39845E' }]} />
            </View>
          )) : <View style={styles.infoCard}><ThemedText style={styles.muted}>{t('route.noBus')}</ThemedText></View>}

          <View style={styles.sectionHead}><ThemedText style={styles.sectionTitle}>{t('route.stops')}</ThemedText><ThemedText style={styles.muted}>{t('route.stopsCount', { n: item.stops.length })}</ThemedText></View>
          <View style={styles.stopsCard}>
            {item.stops.map((stop, index) => (
              <Pressable
                key={stop.id}
                onPress={() => setStopId(stop.id === stopId ? null : stop.id)}
                style={[styles.stopRow, stop.id === stopId && styles.stopRowActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: stop.id === stopId }}>
                <View style={styles.stopMarkerCol}>
                  <View style={[styles.stopMarker, index === 0 || index === item.stops.length - 1 ? styles.stopMarkerEnd : null]}>
                    <ThemedText style={styles.stopMarkerGlyph}>▣</ThemedText>
                  </View>
                  {index !== item.stops.length - 1 && <View style={styles.stopConnector} />}
                </View>
                <View style={styles.stopInfo}><ThemedText style={styles.stopName}>{stop.name}</ThemedText><ThemedText style={styles.muted}>{index === 0 ? t('route.firstStop') : index === item.stops.length - 1 ? t('route.lastStop') : t('route.nthStop', { n: index + 1 })}</ThemedText></View>
              </Pressable>
            ))}
          </View>

          <View style={styles.ontimeCard}>
            <View style={styles.ontimeTop}><ThemedText style={styles.ontimeEyebrow}>{t('route.ontimeEyebrow')}</ThemedText><View style={styles.clockIcon}><ThemedText style={styles.clockGlyph}>◷</ThemedText></View></View>
            <ThemedText style={styles.ontimeTitle}>{t('route.ontimeTitle')}</ThemedText>
            <ThemedText style={styles.ontimeBody}>{t('route.ontimeBody')}</ThemedText>
            {chosenStop ? (
              <>
                <ThemedText style={styles.ontimeNote}>{t('route.ontimeFor', { s: chosenStop.name })}</ThemedText>
                <DeparturePlan
                  key={chosenStop.id}
                  stopId={chosenStop.id}
                  myLocation={null}
                  colorOf={(id) => routeColor(id ?? '', Brand.grey)}
                  hideTitle
                />
              </>
            ) : (
              <ThemedText style={styles.ontimeNote}>{t('route.ontimeNote')}</ThemedText>
            )}
          </View>

          <Pressable onPress={() => router.push({ pathname: '/map', params: { route: item.route_id, ts: String(Date.now()) } })} style={styles.primaryButton}>
            <ThemedText style={styles.primaryButtonText}>{t('route.openMap')}</ThemedText>
          </Pressable>
        </>}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { paddingHorizontal: 20, gap: 18 }, flex: { flex: 1 },
  header: { height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }, backText: { fontSize: 30, lineHeight: 34, color: Brand.charcoal }, headerTitle: { fontSize: 17, fontWeight: '800' },
  routeCard: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 15, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: '#EEE8DA' }, routeBadge: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center' }, routeBadgeText: { color: '#FFFFFF', fontSize: 23, fontWeight: '900' }, routeName: { fontSize: 16, fontWeight: '900' }, muted: { color: Brand.grey, fontSize: 12, lineHeight: 17 }, livePill: { backgroundColor: '#E6F3E9', borderRadius: 99, paddingHorizontal: 9, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 5 }, liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#39845E' }, liveText: { color: '#286B45', fontSize: 10, fontWeight: '800' },
  mapPreview: { height: 190, borderRadius: 23, backgroundColor: '#E7EDE5', overflow: 'hidden', position: 'relative' }, mapCaption: { position: 'absolute', bottom: 10, left: 12, backgroundColor: 'rgba(255,255,255,.88)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99 }, mapCaptionText: { color: Brand.charcoal, fontSize: 10, fontWeight: '800' },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 }, sectionTitle: { fontSize: 17, fontWeight: '900' }, busCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#EEE8DA' }, busIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: '#F8E9BF', alignItems: 'center', justifyContent: 'center' }, busIconText: { fontSize: 24, color: Brand.charcoal }, busName: { fontSize: 14, fontWeight: '900' }, occupancyDot: { width: 10, height: 10, borderRadius: 5 }, infoCard: { backgroundColor: '#FFFFFF', padding: 15, borderRadius: 17 },
  stopsCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: '#EEE8DA' }, stopRow: { minHeight: 52, flexDirection: 'row', gap: 12, borderRadius: 12, marginHorizontal: -6, paddingHorizontal: 6 }, stopRowActive: { backgroundColor: '#FBECC4' }, stopMarkerCol: { width: 24, alignItems: 'center' }, stopMarker: { width: 22, height: 22, borderRadius: 7, backgroundColor: '#F8E9BF', alignItems: 'center', justifyContent: 'center', zIndex: 1 }, stopMarkerEnd: { backgroundColor: Brand.mustard }, stopMarkerGlyph: { fontSize: 12, color: Brand.charcoal }, stopConnector: { position: 'absolute', top: 22, bottom: -2, width: 2, backgroundColor: '#E5D7B6' }, stopInfo: { flex: 1, paddingBottom: 12 }, stopName: { fontSize: 13, fontWeight: '800' },
  ontimeCard: { backgroundColor: Brand.charcoal, borderRadius: 22, padding: 18, gap: 8 }, ontimeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, ontimeEyebrow: { color: Brand.gold, fontSize: 9, letterSpacing: 1.2, fontWeight: '900' }, clockIcon: { width: 32, height: 32, borderRadius: 11, backgroundColor: '#FFFFFF1A', alignItems: 'center', justifyContent: 'center' }, clockGlyph: { color: Brand.gold, fontSize: 22 }, ontimeTitle: { color: '#FFFFFF', fontSize: 21, lineHeight: 26, fontWeight: '900' }, ontimeBody: { color: '#E5E1D8', fontSize: 12, lineHeight: 18 }, ontimeNote: { color: Brand.gold, fontSize: 10, lineHeight: 15, fontWeight: '700', marginTop: 4 },
  primaryButton: { backgroundColor: Brand.mustard, borderRadius: 16, paddingVertical: 16, alignItems: 'center' }, primaryButtonText: { color: Brand.charcoal, fontSize: 14, fontWeight: '900' }, empty: { padding: 20, alignItems: 'center', gap: 10 }, link: { color: Brand.goldText, fontWeight: '800' },
});
