import * as Location from 'expo-location';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import type { LatLng } from '@/components/map/map-html';
import { ThemedText } from '@/components/themed-text';
import { Brand } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { ApiError, DEPARTURE_MODES, getDeparturePlan } from '@/services/ApiService';

type PlanBus = { bus_id: string; plate?: string; route_id: string | null; eta_minutes: number; arrive_at: string | null; leave_by: string | null; leave_in_minutes: number };
type Plan = { travel: { distance_m: number | null; minutes: number | null; source: 'ontime' | 'perkiraan' }; buses: PlanBus[] };
type Props = { stopId: string; myLocation: LatLng | null; colorOf: (routeId: string | null) => string; hideTitle?: boolean };

function distanceText(m: number | null) { return m == null ? '–' : m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`; }

export function DeparturePlan({ stopId, myLocation, colorOf, hideTitle = false }: Props) {
  const { t } = useLanguage();
  const [mode, setMode] = useState('jalan');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestRef = useRef(0);

  async function calculate(nextMode: string) {
    const requestId = ++requestRef.current;
    const current = () => requestRef.current === requestId;
    setMode(nextMode); setLoading(true); setError('');
    try {
      let here = myLocation;
      if (!here) {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted) { if (current()) setError(t('depart.locDenied')); return; }
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        here = { lat: position.coords.latitude, lng: position.coords.longitude };
      }
      const result = await getDeparturePlan(stopId, { ...here, mode: nextMode }) as Plan;
      if (current()) setPlan(result);
    } catch (e) {
      if (current()) setError(e instanceof ApiError ? e.message : t('depart.error'));
    } finally { if (current()) setLoading(false); }
  }

  function pickMode(next: string) { if (loading) return; if (plan) calculate(next); else setMode(next); }
  const first = plan?.buses[0];

  return (
    <View style={styles.card}>
      {!hideTitle && <View style={styles.heading}><View style={styles.headingIcon}><ThemedText style={styles.clock}>◷</ThemedText></View><View style={styles.headingCopy}><ThemedText style={styles.eyebrow}>{t('depart.eyebrow')}</ThemedText><ThemedText style={styles.title}>{t('depart.title')}</ThemedText></View></View>}
      <View style={styles.modes}>
        {DEPARTURE_MODES.map((m: string) => <Pressable key={m} onPress={() => pickMode(m)} style={[styles.mode, m === mode && styles.modeActive]} accessibilityRole="button" accessibilityState={{ selected: m === mode }}><ThemedText style={[styles.modeText, m === mode && styles.modeTextActive]}>{t(`depart.mode.${m}` as 'depart.mode.jalan')}</ThemedText></Pressable>)}
      </View>
      {loading ? <ActivityIndicator color={Brand.charcoal} style={styles.state} /> : plan ? (
        <View style={styles.result}>
          <View style={styles.travelRow}><ThemedText style={styles.travel}>{t('depart.travel', { m: plan.travel.minutes ?? '–', d: distanceText(plan.travel.distance_m) })}</ThemedText><View style={[styles.source, plan.travel.source === 'ontime' && styles.sourceOntime]}><ThemedText style={styles.sourceText}>{plan.travel.source === 'ontime' ? t('depart.srcOntime') : t('depart.srcEstimate')}</ThemedText></View></View>
          {first ? <>
            <ThemedText style={styles.leave}>{first.leave_in_minutes <= 0 ? t('depart.leaveNow') : t('depart.leaveIn', { n: first.leave_in_minutes })}</ThemedText>
            <ThemedText style={styles.detail}>{t('depart.detail', { by: first.leave_by ?? '–', plate: first.plate ?? first.bus_id, at: first.arrive_at ?? '–' })}</ThemedText>
            {plan.buses.slice(1).map(b => <View key={b.bus_id} style={styles.otherRow}><View style={[styles.badge, { backgroundColor: colorOf(b.route_id) }]}><ThemedText style={styles.badgeText}>{b.route_id ?? '?'}</ThemedText></View><ThemedText style={styles.otherText}>{t('depart.detail', { by: b.leave_by ?? '–', plate: b.plate ?? b.bus_id, at: b.arrive_at ?? '–' })}</ThemedText></View>)}
          </> : <ThemedText style={styles.detail}>{t('depart.noBus')}</ThemedText>}
        </View>
      ) : <ThemedText style={styles.helper}>{t('depart.helper')}</ThemedText>}
      {!!error && <ThemedText style={styles.error}>{error}</ThemedText>}
      {!loading && <Pressable onPress={() => calculate(mode)} style={styles.button}><ThemedText style={styles.buttonText}>{plan ? t('depart.recalc') : t('depart.calc')}</ThemedText><ThemedText style={styles.buttonArrow}>→</ThemedText></Pressable>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FBECC4', borderWidth: 1, borderColor: '#E9CC79', borderRadius: 20, padding: 16, marginBottom: 12, gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 11 }, headingIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: Brand.charcoal, alignItems: 'center', justifyContent: 'center' }, clock: { color: Brand.gold, fontSize: 25, lineHeight: 30 }, headingCopy: { flex: 1, gap: 2 }, eyebrow: { color: '#80601B', fontSize: 9, fontWeight: '900', letterSpacing: 1.1 }, title: { color: Brand.charcoal, fontSize: 18, lineHeight: 23, fontWeight: '900' },
  modes: { flexDirection: 'row', gap: 7 }, mode: { flex: 1, alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: '#E2C676', backgroundColor: '#FFF9E9', paddingVertical: 9, paddingHorizontal: 5 }, modeActive: { backgroundColor: Brand.charcoal, borderColor: Brand.charcoal }, modeText: { color: Brand.charcoal, fontSize: 11, fontWeight: '700' }, modeTextActive: { color: Brand.gold, fontWeight: '900' }, state: { marginVertical: 10 }, helper: { color: '#66552F', fontSize: 12, lineHeight: 17 }, result: { gap: 5 }, travelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }, travel: { color: Brand.charcoal, fontSize: 12, fontWeight: '700' }, source: { borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3, backgroundColor: '#EFE4C8' }, sourceOntime: { backgroundColor: '#E5A817' }, sourceText: { color: Brand.charcoal, fontSize: 10, fontWeight: '800' }, leave: { color: Brand.charcoal, fontSize: 23, lineHeight: 29, fontWeight: '900', marginTop: 3 }, detail: { color: '#514A3A', fontSize: 12, lineHeight: 17 }, otherRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }, badge: { borderRadius: 7, minWidth: 25, paddingHorizontal: 6, alignItems: 'center' }, badgeText: { color: '#fff', fontSize: 11, lineHeight: 19, fontWeight: '900' }, otherText: { flex: 1, color: '#514A3A', fontSize: 11, lineHeight: 16 }, error: { color: '#B3261E', fontSize: 12 }, button: { backgroundColor: Brand.charcoal, borderRadius: 13, minHeight: 43, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, buttonText: { color: Brand.gold, fontSize: 12, fontWeight: '900' }, buttonArrow: { color: Brand.gold, fontSize: 20, fontWeight: '700' },
});
