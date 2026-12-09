import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { STATUS_COLOR, type BusStatus, type Stop } from '@/components/map/map-html';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing, Brand } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/hooks/use-theme';
import {
  ApiError,
  getDeviceSetup,
  postAlighting,
  postBoarding,
} from '@/services/ApiService';
import { validateAlighting } from '@/utils/validators';

type Bus = {
  bus_id: string;
  plate?: string;
  route_id: string;
  route_code?: string;
  passengers: number;
  capacity: number;
  percent: number;
  status: BusStatus;
};

function errorMessage(e: unknown, fallback: string) {
  return e instanceof ApiError ? e.message : fallback;
}

type StopsByRoute = Record<string, Stop[]>;
// Balasan tap naik/turun: bus terbaru (card hanya ada di mode data contoh).
type DeviceReply = { bus: Bus; card?: string; stop_id: string };

// Mengambil daftar bus + halte setiap rute sekaligus.
async function fetchSetup() {
  return (await getDeviceSetup()) as { fleet: Bus[]; stopsByRoute: StopsByRoute };
}

// Nama yang tampil untuk satu bus: plat nomor (id bus dari server berupa kode acak).
function busName(b: Bus) {
  return b.plate ?? b.bus_id;
}

// Tombol pilihan kecil (untuk memilih bus / halte).
function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        { backgroundColor: active ? Brand.mustard : theme.backgroundSelected },
      ]}>
      <ThemedText type="small" style={active ? styles.chipTextActive : undefined}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export default function SimulatorScreen() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const theme = useTheme();

  const [fleet, setFleet] = useState<Bus[]>([]);
  const [stopsByRoute, setStopsByRoute] = useState<StopsByRoute>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [busId, setBusId] = useState('');
  const [stopId, setStopId] = useState('');
  const [alightText, setAlightText] = useState('');
  const [formError, setFormError] = useState('');

  const [busy, setBusy] = useState(false); // sedang mengirim ke "perangkat"
  const [actionError, setActionError] = useState('');
  const [lastEvent, setLastEvent] = useState('');

  function applySetup(data: { fleet: Bus[]; stopsByRoute: StopsByRoute }) {
    setFleet(data.fleet);
    setStopsByRoute(data.stopsByRoute);
    const first = data.fleet[0];
    setBusId((cur) => cur || first?.bus_id || '');
    setStopId((cur) => cur || (first && data.stopsByRoute[first.route_id]?.[0]?.id) || '');
  }

  // Pemuatan pertama.
  useEffect(() => {
    let active = true;
    fetchSetup()
      .then((d) => active && applySetup(d))
      .catch((e) => active && setLoadError(errorMessage(e, t('sim.loadError'))))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [t]);

  function retry() {
    setLoadError('');
    setLoading(true);
    fetchSetup()
      .then(applySetup)
      .catch((e) => setLoadError(errorMessage(e, t('sim.loadError'))))
      .finally(() => setLoading(false));
  }

  const bus = fleet.find((b) => b.bus_id === busId);
  // Halte yang bisa dipilih = halte di rute bus yang sedang dipilih.
  const stops = bus ? (stopsByRoute[bus.route_id] ?? []) : [];
  const stopName = stops.find((s) => s.id === stopId)?.name ?? '-';

  // Mengganti data satu bus di daftar dengan data terbaru dari ApiService.
  function updateBus(updated: Bus) {
    setFleet((list) => list.map((b) => (b.bus_id === updated.bus_id ? updated : b)));
  }

  async function handleBoarding() {
    if (!bus) return;
    setActionError('');
    setBusy(true);
    try {
      const res = (await postBoarding(bus.bus_id, stopId)) as DeviceReply;
      updateBus(res.bus);
      setLastEvent(
        res.card ? t('sim.boardedCard', { c: res.card, s: stopName }) : t('sim.boardedOne', { s: stopName }),
      );
    } catch (e) {
      setActionError(errorMessage(e, t('sim.boardError')));
    } finally {
      setBusy(false);
    }
  }

  async function handleAlighting() {
    if (!bus) return;
    setActionError('');
    // Validasi form dulu, baru kirim.
    const msg = validateAlighting(alightText, bus.passengers, t);
    setFormError(msg);
    if (msg) return;

    const count = Number(alightText.trim());
    setBusy(true);
    try {
      const res = (await postAlighting(bus.bus_id, stopId, count)) as DeviceReply;
      updateBus(res.bus);
      setLastEvent(t('sim.alighted', { n: count, s: stopName }));
      setAlightText('');
    } catch (e) {
      setActionError(errorMessage(e, t('sim.alightError')));
    } finally {
      setBusy(false);
    }
  }

  // --- Tampilan ---
  if (user?.role !== 'operator') {
    return (
      <ThemedView style={[styles.flex, styles.center]}>
        <ThemedText themeColor="textSecondary">{t('sim.operatorOnly')}</ThemedText>
      </ThemedView>
    );
  }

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
        <Pressable onPress={retry} style={styles.button}>
          <ThemedText style={styles.buttonText}>{t('common.retry')}</ThemedText>
        </Pressable>
      </ThemedView>
    );
  }

  if (fleet.length === 0) {
    return (
      <ThemedView style={[styles.flex, styles.center]}>
        <ThemedText themeColor="textSecondary">{t('sim.noBus')}</ThemedText>
      </ThemedView>
    );
  }

  const color = bus ? STATUS_COLOR[bus.status] : '#555';

  return (
    <ThemedView style={styles.flex}>
      <SafeAreaView style={styles.flex}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <ThemedText type="subtitle">{t('sim.title')}</ThemedText>

            <View style={styles.demoBanner}>
              <ThemedText style={styles.demoText}>
                {t('sim.demo')}
              </ThemedText>
            </View>

            <ThemedText type="smallBold">{t('sim.pickBus')}</ThemedText>
            <View style={styles.chipRow}>
              {fleet.map((b) => (
                <Chip
                  key={b.bus_id}
                  label={`${busName(b)} (${b.route_code ?? b.route_id})`}
                  active={b.bus_id === busId}
                  onPress={() => {
                    setBusId(b.bus_id);
                    // Ganti ke halte pertama rute bus ini kalau halte sekarang tidak dilewati.
                    const routeStops = stopsByRoute[b.route_id] ?? [];
                    if (!routeStops.some((st) => st.id === stopId)) {
                      setStopId(routeStops[0]?.id ?? '');
                    }
                    setFormError('');
                    setActionError('');
                  }}
                />
              ))}
            </View>

            <ThemedText type="smallBold">{t('sim.currentStop')}</ThemedText>
            <View style={styles.chipRow}>
              {stops.map((s) => (
                <Chip
                  key={s.id}
                  label={s.name}
                  active={s.id === stopId}
                  onPress={() => setStopId(s.id)}
                />
              ))}
            </View>

            {bus && (
              <ThemedView type="backgroundElement" style={styles.card}>
                <ThemedText type="small" themeColor="textSecondary">
                  {t('sim.occupancy', { b: busName(bus) })}
                </ThemedText>
                <ThemedText style={[styles.occupancy, { color }]}>
                  {bus.passengers}/{bus.capacity} · {bus.status}
                </ThemedText>
                <View style={[styles.barTrack, { backgroundColor: theme.backgroundSelected }]}>
                  <View
                    style={[styles.barFill, { width: `${Math.min(100, bus.percent)}%`, backgroundColor: color }]}
                  />
                </View>
              </ThemedView>
            )}

            {/* Pembaca kartu: satu tap = satu penumpang naik */}
            <Pressable
              onPress={handleBoarding}
              disabled={busy || !bus}
              style={({ pressed }) => [styles.button, (pressed || busy) && styles.dim]}>
              {busy ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <ThemedText style={styles.buttonText}>{t('sim.tapBoard')}</ThemedText>
              )}
            </Pressable>

            {/* Tombol turun: jumlah penumpang yang turun di halte ini */}
            <ThemedText type="small" themeColor="textSecondary" style={styles.lowKey}>
              {t('sim.alightLabel')}
            </ThemedText>
            <View style={styles.alightRow}>
              <TextInput
                style={[
                  styles.input,
                  {
                    color: theme.text,
                    backgroundColor: theme.backgroundElement,
                    borderColor: formError ? '#D93025' : theme.backgroundSelected,
                  },
                ]}
                value={alightText}
                onChangeText={(text) => {
                  setAlightText(text);
                  if (formError) setFormError('');
                }}
                placeholder={t('sim.alightPlaceholder')}
                placeholderTextColor={theme.textSecondary}
                keyboardType="number-pad"
                editable={!busy}
                onSubmitEditing={handleAlighting}
              />
              <Pressable
                onPress={handleAlighting}
                disabled={busy || !bus}
                style={({ pressed }) => [
                  styles.button,
                  styles.alightButton,
                  (pressed || busy) && styles.dim,
                ]}>
                <ThemedText style={styles.buttonText}>{t('sim.alightButton')}</ThemedText>
              </Pressable>
            </View>
            {!!formError && <ThemedText style={styles.fieldError}>{formError}</ThemedText>}

            {!!actionError && (
              <View style={styles.errorBox}>
                <ThemedText style={styles.errorBoxText}>{actionError}</ThemedText>
              </View>
            )}

            {!!lastEvent && !actionError && (
              <ThemedText type="small" themeColor="textSecondary">
                {t('sim.last', { e: lastEvent })}
              </ThemedText>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  content: {
    padding: Spacing.four,
    paddingTop: Spacing.five,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  demoBanner: {
    backgroundColor: '#FBECC4',
    borderColor: '#D99A12',
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.three,
  },
  demoText: { color: '#684700', fontSize: 14, lineHeight: 20, fontWeight: 600 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { borderRadius: 16, paddingVertical: Spacing.one + 2, paddingHorizontal: Spacing.three },
  chipTextActive: { color: Brand.charcoal },
  card: { borderRadius: 20, padding: Spacing.four, gap: Spacing.three, borderWidth: 1, borderColor: '#E9DFC8', backgroundColor: '#FFFFFF', shadowColor: '#463711', shadowOpacity: 0.045, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
  occupancy: { fontSize: 28, lineHeight: 36, fontWeight: 700 },
  barTrack: { height: 10, borderRadius: 5, overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 5 },
  button: {
    backgroundColor: Brand.mustard,
    borderRadius: 14,
    paddingVertical: 15,
    paddingHorizontal: Spacing.four,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: Brand.charcoal, fontWeight: 700 },
  dim: { opacity: 0.7 },
  alightRow: { flexDirection: 'row', gap: Spacing.two },
  alightButton: { backgroundColor: '#8A94A6', paddingVertical: 10 },
  lowKey: { marginTop: Spacing.three },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
    fontSize: 16,
  },
  fieldError: { color: '#D93025', fontSize: 13, lineHeight: 18 },
  errorText: { color: '#B3261E', textAlign: 'center', paddingHorizontal: Spacing.four },
  errorBox: { backgroundColor: '#FDECEA', borderRadius: 8, padding: Spacing.three },
  errorBoxText: { color: '#B3261E', fontSize: 14, lineHeight: 20 },
});
