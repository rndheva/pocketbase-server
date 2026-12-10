// Kartu "Kapan harus berangkat?" di panel halte (tab Peta).
// Pengguna memilih cara ke halte (jalan kaki, motor, mobil), lalu aplikasi meminta
// layanan integrasi menghitung jam berangkat paling lambat supaya tidak ketinggalan bus.
// Waktu perjalanan ke halte berasal dari OnTime; kalau OnTime sedang mati, server memakai perkiraan jarak.
import * as Location from 'expo-location';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import type { LatLng } from '@/components/map/map-html';
import { ThemedText } from '@/components/themed-text';
import { Brand, Spacing } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { ApiError, DEPARTURE_MODES, getDeparturePlan } from '@/services/ApiService';

type PlanBus = {
  bus_id: string;
  plate?: string;
  route_id: string | null;
  eta_minutes: number;
  arrive_at: string | null;
  leave_by: string | null;
  leave_in_minutes: number;
};
type Plan = {
  travel: { distance_m: number | null; minutes: number | null; source: 'ontime' | 'perkiraan' };
  buses: PlanBus[];
};

type Props = {
  stopId: string;
  myLocation: LatLng | null; // lokasi dari tombol lokasi di peta (kalau sudah ada)
  colorOf: (routeId: string | null) => string; // warna badge rute
  hideTitle?: boolean; // true kalau judul sudah ditulis oleh kartu di sekitarnya
};

function distanceText(m: number | null) {
  if (m == null) return '–';
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
}

export function DeparturePlan({ stopId, myLocation, colorOf, hideTitle = false }: Props) {
  const { t } = useLanguage();
  const [mode, setMode] = useState('jalan');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Hanya jawaban dari tombol yang terakhir ditekan yang dipakai.
  // (Pindah halte membuat kartu ini dibuat ulang lewat key={stop.id} di layar Peta.)
  const requestRef = useRef(0);

  async function calculate(nextMode: string) {
    const requestId = ++requestRef.current;
    const stillCurrent = () => requestRef.current === requestId;
    setMode(nextMode);
    setLoading(true);
    setError('');
    try {
      let here = myLocation;
      if (!here) {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (!perm.granted) {
          if (stillCurrent()) setError(t('depart.locDenied'));
          return;
        }
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      }
      const result = (await getDeparturePlan(stopId, { ...here, mode: nextMode })) as Plan;
      if (stillCurrent()) setPlan(result);
    } catch (e) {
      if (stillCurrent()) setError(e instanceof ApiError ? e.message : t('depart.error'));
    } finally {
      if (stillCurrent()) setLoading(false);
    }
  }

  // Ganti moda: kalau sudah pernah dihitung, langsung hitung ulang dengan moda baru.
  function pickMode(m: string) {
    if (loading) return;
    if (plan) calculate(m);
    else setMode(m);
  }

  const first = plan?.buses[0];
  const others = plan?.buses.slice(1) ?? [];

  return (
    <View style={styles.card}>
      {!hideTitle && (
        <>
          <ThemedText style={styles.eyebrow}>{t('depart.eyebrow')}</ThemedText>
          <ThemedText style={styles.title}>{t('depart.title')}</ThemedText>
        </>
      )}

      <View style={styles.modes}>
        {DEPARTURE_MODES.map((m: string) => (
          <Pressable
            key={m}
            onPress={() => pickMode(m)}
            style={[styles.mode, m === mode && styles.modeActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: m === mode }}>
            <ThemedText style={[styles.modeText, m === mode && styles.modeTextActive]}>
              {t(`depart.mode.${m}` as 'depart.mode.jalan')}
            </ThemedText>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator color={Brand.charcoal} style={styles.state} />
      ) : plan ? (
        <View style={styles.result}>
          <View style={styles.travelRow}>
            <ThemedText style={styles.travel}>
              {t('depart.travel', {
                m: plan.travel.minutes ?? '–',
                d: distanceText(plan.travel.distance_m),
              })}
            </ThemedText>
            <View style={[styles.source, plan.travel.source === 'ontime' && styles.sourceOntime]}>
              <ThemedText style={styles.sourceText}>
                {plan.travel.source === 'ontime' ? t('depart.srcOntime') : t('depart.srcEstimate')}
              </ThemedText>
            </View>
          </View>

          {first ? (
            <>
              <ThemedText style={styles.leave}>
                {first.leave_in_minutes <= 0
                  ? t('depart.leaveNow')
                  : t('depart.leaveIn', { n: first.leave_in_minutes })}
              </ThemedText>
              <ThemedText style={styles.detail}>
                {t('depart.detail', {
                  by: first.leave_by ?? '–',
                  plate: first.plate ?? first.bus_id,
                  at: first.arrive_at ?? '–',
                })}
              </ThemedText>
              {others.map((b) => (
                <View key={b.bus_id} style={styles.otherRow}>
                  <View style={[styles.badge, { backgroundColor: colorOf(b.route_id) }]}>
                    <ThemedText style={styles.badgeText}>{b.route_id ?? '?'}</ThemedText>
                  </View>
                  <ThemedText style={styles.otherText}>
                    {t('depart.detail', {
                      by: b.leave_by ?? '–',
                      plate: b.plate ?? b.bus_id,
                      at: b.arrive_at ?? '–',
                    })}
                  </ThemedText>
                </View>
              ))}
            </>
          ) : (
            <ThemedText style={styles.detail}>{t('depart.noBus')}</ThemedText>
          )}
        </View>
      ) : null}

      {!!error && <ThemedText style={styles.error}>{error}</ThemedText>}

      {!loading && (
        <Pressable onPress={() => calculate(mode)} style={styles.button} accessibilityRole="button">
          <ThemedText style={styles.buttonText}>{plan ? t('depart.recalc') : t('depart.calc')}</ThemedText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FBECC4',
    borderWidth: 1,
    borderColor: '#F0D58C',
    borderRadius: 16,
    padding: Spacing.three,
    marginBottom: Spacing.two,
    gap: Spacing.two,
  },
  eyebrow: { color: Brand.goldText, fontSize: 11, lineHeight: 14, fontWeight: 800, letterSpacing: 0.6 },
  title: { color: Brand.charcoal, fontSize: 16, lineHeight: 21, fontWeight: 800 },
  modes: { flexDirection: 'row', gap: Spacing.two },
  mode: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2C676',
    backgroundColor: '#ffffff',
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  modeActive: { backgroundColor: Brand.charcoal, borderColor: Brand.charcoal },
  modeText: { color: Brand.charcoal, fontSize: 13, lineHeight: 18, fontWeight: 600 },
  modeTextActive: { color: Brand.gold, fontWeight: 800 },
  state: { marginVertical: Spacing.two },
  result: { gap: Spacing.one },
  travelRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  travel: { color: Brand.charcoal, fontSize: 13, lineHeight: 18 },
  source: { borderRadius: 8, paddingHorizontal: 6, backgroundColor: '#EFE7D3' },
  sourceOntime: { backgroundColor: Brand.mustard },
  sourceText: { color: Brand.charcoal, fontSize: 11, lineHeight: 16, fontWeight: 700 },
  leave: { color: Brand.charcoal, fontSize: 20, lineHeight: 26, fontWeight: 800, marginTop: Spacing.one },
  detail: { color: '#4A4C48', fontSize: 13, lineHeight: 18 },
  otherRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.one },
  badge: { borderRadius: 6, paddingHorizontal: 6, minWidth: 24, alignItems: 'center' },
  badgeText: { color: '#ffffff', fontSize: 12, lineHeight: 18, fontWeight: 700 },
  otherText: { flex: 1, color: '#4A4C48', fontSize: 12, lineHeight: 17 },
  error: { color: '#B3261E', fontSize: 13, lineHeight: 18 },
  button: {
    alignSelf: 'flex-start',
    backgroundColor: Brand.charcoal,
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  buttonText: { color: Brand.gold, fontSize: 13, lineHeight: 18, fontWeight: 800 },
});
