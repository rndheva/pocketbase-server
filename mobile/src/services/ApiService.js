// Satu-satunya pintu untuk semua panggilan jaringan di aplikasi.
// Layar TIDAK boleh memanggil fetch sendiri, harus lewat file ini.
//
// Backend (PocketBase) disambungkan satu fitur per satu fitur:
// - USE_MOCK_LOGIN = false -> Login ke backend sungguhan (true = akun contoh di mockData.js)
// - USE_MOCK_BUSES = false -> Daftar Bus dari backend di BASE_URL (true = data contoh)
// - USE_MOCK_MAP = false -> Peta, rute, posisi bus, kedatangan dari backend (true = data contoh)
// - USE_MOCK_SIMULATOR = false -> Simulator mencatat naik/turun ke backend (true = data contoh)
// - USE_MOCK_ANALYTICS = false -> Analitik operator dari backend (true = data contoh)
// - USE_MOCK_ATTRACTIONS = false -> Atraksi sekitar dari layanan integrasi tim (INTEGRASI_URL/atraksi -> DELIGHT Travel)
// - USE_MOCK = true        -> fitur lain masih dijawab mockServer.js (backend pura-pura)
//   Jangan ubah USE_MOCK ke false dulu: alamat endpoint fitur lain belum disesuaikan.
// File ini hanya menerjemahkan bentuk data backend ke bentuk yang dipakai layar.
// Hitungan (posisi bus, ETA, okupansi) tetap tugas backend.

import { ApiError } from './apiError';
import ROUTE_ROADS from './routeRoads.json';
import * as mock from './mockServer';

export { ApiError };

export const USE_MOCK = true;
export const USE_MOCK_LOGIN = false;
export const USE_MOCK_BUSES = false;
export const USE_MOCK_SIMULATOR = false;
export const USE_MOCK_MAP = false;
export const USE_MOCK_ANALYTICS = false;
export const USE_MOCK_ATTRACTIONS = false;

const BASE_URL = 'https://bisin.stei.fun/api';
// Layanan integrasi (OnTime, DELIGHT) milik tim kita, dipindah dari STB ke Cloudflare Workers.
const INTEGRASI_URL = 'https://bisin-integrasi.bisin.workers.dev';
const TIMEOUT_MS = 10000;
const SLOW_TIMEOUT_MS = 25000; // panggilan ke API kelompok lain bisa lambat saat pertama kali

// Nama kategori di backend -> nama status di aplikasi. Batas persennya milik backend.
const STATUS_FROM_CATEGORY = { lengang: 'low', sedang: 'light', ramai: 'medium', penuh: 'high' };

// Pembungkus fetch untuk mode backend sungguhan.
async function request(path, { timeoutMs = TIMEOUT_MS, baseUrl = BASE_URL, ...options } = {}) {
  // Batalkan kalau server terlalu lama menjawab, supaya loading tidak berputar selamanya.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  let body = null;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      ...options,
    });
    body = await response.json().catch(() => null); // balasan bukan JSON -> null
  } catch {
    // ditangani di bawah, bersama kasus waktu habis
  } finally {
    clearTimeout(timer);
  }

  if (controller.signal.aborted) {
    throw new ApiError('Server terlalu lama menjawab. Coba lagi.');
  }
  if (!response) {
    throw new ApiError('Tidak bisa terhubung ke server. Periksa koneksi internet kamu.');
  }
  if (response.status === 429) {
    throw new ApiError('Server sedang sibuk. Coba lagi sebentar.', 429);
  }
  if (!response.ok) {
    throw new ApiError(body?.message || 'Terjadi kesalahan pada server.', response.status);
  }
  if (body === null) {
    throw new ApiError('Balasan server tidak bisa dibaca.', response.status);
  }
  return body;
}

// Token login operator, dipasang AuthContext saat masuk dan dihapus saat keluar.
let authToken = null;
export const setAuthToken = (token) => {
  authToken = token || null;
};

const post = (path, data, headers = {}) =>
  request(path, {
    method: 'POST',
    body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', ...headers },
  });
const id = (value) => encodeURIComponent(value);

// --- Akun ---
// -> { token, user: { id, name, email, role } }
export const login = (email, password) =>
  USE_MOCK_LOGIN ? mock.login(email, password) : fetchLogin(email, password);

// Login PocketBase: POST /collections/users/auth-with-password -> { token, record }.
// Password hanya dikirim ke server, tidak disimpan dan tidak masuk pesan error.
export async function fetchLogin(email, password) {
  const identity = String(email ?? '').trim();
  let res;
  try {
    res = await post('/collections/users/auth-with-password', { identity, password });
  } catch (e) {
    // PocketBase membalas 400 untuk email/kata sandi yang salah.
    if (e instanceof ApiError && e.status === 400) {
      throw new ApiError('Email atau kata sandi salah.', 401);
    }
    throw e;
  }
  const record = res.record ?? {};
  // Hanya 2 peran yang dikenal aplikasi. Akun tanpa peran (mis. daftar sendiri) ditolak.
  if (!res.token || (record.role !== 'penumpang' && record.role !== 'operator')) {
    throw new ApiError('Akun ini belum punya peran penumpang atau operator. Hubungi admin.', 403);
  }
  const mail = record.email || identity;
  return {
    token: res.token,
    user: { id: record.id, name: record.name || mail.split('@')[0], email: mail, role: record.role },
  };
}

// --- Daftar bus ---
// -> [{ id, plate, route, occupancy, capacity, status }]
export const getBuses = () => (USE_MOCK_BUSES ? mock.getBuses() : fetchBuses());

// PocketBase menyimpan bus dan okupansi di dua tabel, jadi digabung berdasarkan id bus.
export async function fetchBuses() {
  const [buses, occupancy] = await Promise.all([
    request('/collections/buses/records?expand=route&sort=plate&perPage=500'),
    request('/collections/occupancy/records?perPage=500'),
  ]);
  const occupancyByBus = new Map(occupancy.items.map((o) => [o.bus, o]));

  return buses.items.map((bus) => {
    // Bus yang belum pernah ada penumpang belum punya baris okupansi = kosong (sama seperti backend).
    const occ = occupancyByBus.get(bus.id) ?? { current: 0, category: 'lengang' };
    const route = bus.expand?.route;
    return {
      id: bus.id,
      plate: bus.plate,
      route: route ? `${route.code}: ${route.name}` : 'Rute tidak diketahui',
      occupancy: occ.current,
      capacity: bus.capacity,
      status: STATUS_FROM_CATEGORY[occ.category] ?? occ.category,
    };
  });
}

// --- Analitik operator ---
// -> { stops: [{ stop_id, name, boardings, alightings }]   urut dari naik terbanyak
//      corridors: [{ route_id, name, boardings, alightings, busiest_stop }]
//      hours: [{ hour 0-23, boardings, alightings }] }   selalu 24 jam
export const getAnalytics = () => (USE_MOCK_ANALYTICS ? mock.getAnalytics() : fetchAnalytics());

// GET /bisin/analytics (khusus operator, butuh token). Nama field backend -> nama field layar.
export async function fetchAnalytics() {
  let res;
  try {
    res = await request('/bisin/analytics', {
      headers: authToken ? { Authorization: authToken } : {},
    });
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
      throw new ApiError('Analitik khusus operator. Masuk lagi sebagai operator.', e.status);
    }
    throw e;
  }
  const stops = (res.per_halte ?? [])
    .map((h) => ({ stop_id: h.stop_id, name: h.nama, boardings: h.naik, alightings: h.turun }))
    .sort((x, y) => y.boardings - x.boardings);
  const corridors = (res.per_rute ?? []).map((r) => ({
    route_id: r.route_id,
    name: r.nama,
    boardings: r.naik,
    alightings: r.turun,
    busiest_stop: r.halte_tersibuk ?? '-',
  }));
  // Backend hanya mengirim jam yang ada datanya; layar butuh 24 jam penuh.
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, boardings: 0, alightings: 0 }));
  for (const j of res.per_jam ?? []) {
    const hour = parseInt(String(j.jam), 10);
    if (hour >= 0 && hour < 24) {
      hours[hour].boardings = j.naik;
      hours[hour].alightings = j.turun;
    }
  }
  return { stops, corridors, hours };
}

// --- Peta & kedatangan ---
// Kode rute dari server (A, B, C, D) dipakai sebagai route_id di seluruh layar peta.
// Server hanya menyimpan URUTAN halte, bukan jalur jalan. Jalur yang mengikuti jalan dibuat
// sekali dari OSRM + OpenStreetMap dan disimpan di routeRoads.json. Rute baru yang belum punya
// jalur digambar sebagai garis lurus antar halte.
const destinationOf = (name) => String(name ?? '').split(/\s[-–]\s/).pop();

function toRoute(r) {
  return {
    route_id: r.code,
    name: r.name,
    color: r.color,
    destination: destinationOf(r.name),
    wilayah: r.wilayah,
  };
}

// -> [{ route_id, name, color, destination, wilayah }]
export const getRoutes = () => (USE_MOCK_MAP ? mock.getRoutes() : fetchRoutes());

export async function fetchRoutes() {
  const routes = await request('/collections/routes/records?sort=code&perPage=500');
  return routes.items.map(toRoute);
}

// Rute beserta halte (berurutan) dan jalurnya, sekali ambil untuk seluruh peta.
// -> [{ route_id, name, color, destination, wilayah,
//       stops: [{ id, name, lat, lng }], path: [[lat, lng], ...] }]
export const getMapRoutes = () => (USE_MOCK_MAP ? mock.getMapRoutes() : fetchMapRoutes());

export async function fetchMapRoutes() {
  const [routes, routeStops] = await Promise.all([
    request('/collections/routes/records?sort=code&perPage=500'),
    request('/collections/route_stops/records?expand=stop&sort=sequence&perPage=500'),
  ]);
  return routes.items.map((r) => {
    const stops = routeStops.items
      .filter((rs) => rs.route === r.id && rs.expand?.stop)
      .map((rs) => ({
        id: rs.expand.stop.id,
        name: rs.expand.stop.name,
        lat: rs.expand.stop.latitude,
        lng: rs.expand.stop.longitude,
      }));
    const path = ROUTE_ROADS.routes[r.code] ?? stops.map((s) => [s.lat, s.lng]);
    return { ...toRoute(r), stops, path };
  });
}

// Posisi bus. routeId kosong (null) = semua rute. heading dari server (derajat dari utara);
// kalau kosong, nilainya null dan peta menghitung sendiri dari gerak bus di sepanjang jalur.
// -> [{ bus_id, plate, route_id, lat, lng, heading, status, passengers, capacity }]
/** @param {string | null} [routeId] */
export const getBusPositions = (routeId = null) =>
  USE_MOCK_MAP ? mock.getBusPositions(routeId) : fetchBusPositions(routeId);

export async function fetchBusPositions(routeId = null) {
  const [locations, buses, occupancy] = await Promise.all([
    request('/collections/bus_locations/records?perPage=500'),
    request('/collections/buses/records?expand=route&perPage=500'),
    request('/collections/occupancy/records?perPage=500'),
  ]);
  const busById = new Map(buses.items.map((b) => [b.id, b]));
  const occupancyByBus = new Map(occupancy.items.map((o) => [o.bus, o]));
  return locations.items
    .map((loc) => {
      const bus = busById.get(loc.bus);
      const code = bus?.expand?.route?.code;
      if (!bus || !code) return null;
      const o = occupancyByBus.get(bus.id) ?? { current: 0, category: 'lengang' };
      return {
        bus_id: bus.id,
        plate: bus.plate,
        route_id: code,
        lat: loc.latitude,
        lng: loc.longitude,
        heading: typeof loc.heading === 'number' ? loc.heading : null,
        status: STATUS_FROM_CATEGORY[o.category] ?? o.category,
        passengers: o.current,
        capacity: bus.capacity,
      };
    })
    .filter((b) => b && (!routeId || b.route_id === routeId));
}

// Bus yang menuju sebuah halte. Server meminta login (token) untuk endpoint ini.
// -> [{ bus_id, plate, route_id, eta_minutes, destination, passengers, capacity, percent, status }]
export const getArrivals = (stopId) =>
  USE_MOCK_MAP ? mock.getArrivals(stopId) : fetchArrivals(stopId);

export async function fetchArrivals(stopId) {
  let res;
  try {
    res = await request(`/bisin/arrivals?stop_id=${id(stopId)}`, {
      headers: authToken ? { Authorization: authToken } : {},
    });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      throw new ApiError('Sesi habis. Masuk lagi untuk melihat kedatangan bus.', 401);
    }
    throw e;
  }
  return (res.arrivals ?? []).map((a) => ({
    bus_id: a.bus_id,
    plate: a.plate,
    route_id: a.route?.code,
    eta_minutes: a.eta_minutes,
    destination: destinationOf(a.route?.name),
    passengers: a.occupancy?.current ?? 0,
    capacity: a.occupancy?.capacity ?? 0,
    percent: Math.round(a.occupancy?.percentage ?? 0),
    status: STATUS_FROM_CATEGORY[a.occupancy?.category] ?? a.occupancy?.category,
  }));
}

// --- Perangkat bus (simulator demo) ---
// -> [{ bus_id, plate, route_id, passengers, capacity, percent, status }]
export const getFleet = () => (USE_MOCK ? mock.getFleet() : request('/fleet'));
// Layar Simulator mengambil bus + halte setiap rute sekaligus lewat satu fungsi ini.
// -> { fleet: [{ bus_id, plate, route_id, route_code, passengers, capacity, percent, status }],
//      stopsByRoute: { [route_id]: [{ id, name, lat, lng }] } }
export const getDeviceSetup = () =>
  USE_MOCK_SIMULATOR ? mock.getDeviceSetup() : fetchDeviceSetup();

// Bentuk satu bus untuk layar Simulator. Persen dan kategori dihitung backend, bukan di sini.
function toDeviceBus(bus, occ) {
  const o = occ ?? { current: 0, percentage: 0, category: 'lengang' };
  return {
    bus_id: bus.id,
    plate: bus.plate,
    route_id: bus.route,
    route_code: bus.expand?.route?.code,
    passengers: o.current,
    capacity: bus.capacity,
    percent: Math.round(o.percentage ?? 0),
    status: STATUS_FROM_CATEGORY[o.category] ?? o.category,
  };
}

export async function fetchDeviceSetup() {
  const [buses, occupancy, routeStops] = await Promise.all([
    request('/collections/buses/records?expand=route&sort=plate&perPage=500'),
    request('/collections/occupancy/records?perPage=500'),
    request('/collections/route_stops/records?expand=stop&sort=sequence&perPage=500'),
  ]);
  const occupancyByBus = new Map(occupancy.items.map((o) => [o.bus, o]));
  const fleet = buses.items.map((bus) => toDeviceBus(bus, occupancyByBus.get(bus.id)));

  // Halte per rute, urutannya sudah diurutkan server lewat "sequence".
  const stopsByRoute = {};
  for (const rs of routeStops.items) {
    const stop = rs.expand?.stop;
    if (!stop) continue;
    (stopsByRoute[rs.route] ??= []).push({
      id: stop.id,
      name: stop.name,
      lat: stop.latitude,
      lng: stop.longitude,
    });
  }
  return { fleet, stopsByRoute };
}

// Satu "tap" di perangkat bus = satu event ke backend: POST /bisin/events.
// Backend butuh trip yang sedang berjalan milik bus itu, jadi dicari dulu.
// Pengirim harus login sebagai operator (token dikirim lewat header Authorization).
const ID_PATTERN = /^[A-Za-z0-9]+$/; // id PocketBase, mencegah filter disisipi teks lain

async function sendEvent(busId, stopId, jenis, jumlah) {
  if (!ID_PATTERN.test(String(busId))) throw new ApiError('Bus tidak dikenal.', 400);
  const filter = encodeURIComponent(`bus='${busId}' && status='ongoing'`);
  const [bus, trips] = await Promise.all([
    request(`/collections/buses/records/${id(busId)}?expand=route`),
    request(`/collections/trips/records?filter=${filter}&perPage=1`),
  ]);
  const trip = trips.items[0];
  if (!trip) throw new ApiError('Bus ini tidak punya perjalanan yang sedang berjalan.', 409);

  let result;
  try {
    result = await post(
      '/bisin/events',
      {
        // event_id unik supaya event yang sama tidak dihitung dua kali oleh backend
        event_id: `app-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
        bus_id: busId,
        trip_id: trip.id,
        stop_id: stopId,
        jenis,
        jumlah,
      },
      authToken ? { Authorization: authToken } : {},
    );
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      throw new ApiError('Sesi habis atau akun ini bukan operator. Masuk lagi sebagai operator.', 401);
    }
    throw e; // pesan 400 dari backend sudah berbahasa Indonesia, tampilkan apa adanya
  }
  return {
    bus: toDeviceBus(bus, {
      current: result.current,
      percentage: result.percentage,
      category: result.category,
    }),
    stop_id: stopId,
  };
}

export const fetchBoarding = (busId, stopId) => sendEvent(busId, stopId, 'board', 1);
export const fetchAlighting = (busId, stopId, count) => sendEvent(busId, stopId, 'alight', count);

// Mode contoh juga mengirim nomor kartu samaran (card), mode backend tidak punya kartu.
// -> { bus, card?, stop_id }
export const postBoarding = (busId, stopId) =>
  USE_MOCK_SIMULATOR ? mock.postBoarding(busId, stopId) : fetchBoarding(busId, stopId);
// -> { bus, stop_id }
export const postAlighting = (busId, stopId, count) =>
  USE_MOCK_SIMULATOR
    ? mock.postAlighting(busId, stopId, count)
    : fetchAlighting(busId, stopId, count);

// --- Beranda ---
// Atraksi sekitar. Layanan integrasi kita meneruskan ke DELIGHT Travel (publik, tanpa kunci di aplikasi) dan
// menyimpan hasilnya sementara, jadi panggilan pertama bisa lambat.
// Pusat pencarian bawaan: Alun-alun Bandung. category kosong = semua kategori.
// -> [{ id, name, category, distance_m, lat, lng, nearest_stop }] terdekat dulu
export const DEFAULT_CENTER = { lat: -6.9215, lng: 107.6071 };
/** @param {{ lat?: number, lng?: number, category?: string | null }} [opts] */
export const getAttractions = (opts = {}) =>
  USE_MOCK_ATTRACTIONS ? mock.getAttractions(opts.category) : fetchAttractions(opts);

export async function fetchAttractions({ lat, lng, category } = {}) {
  const center = { lat: lat ?? DEFAULT_CENTER.lat, lng: lng ?? DEFAULT_CENTER.lng };
  let query = `lat=${center.lat}&lng=${center.lng}&radius=3000`;
  if (category) query += `&category=${id(category)}`;
  const res = await request(`/atraksi?${query}`, {
    timeoutMs: SLOW_TIMEOUT_MS,
    baseUrl: INTEGRASI_URL,
  });
  return (res.atraksi ?? []).map((p) => ({
    id: String(p.id),
    name: p.nama,
    category: p.kategori ?? 'lainnya',
    distance_m: p.jarak_dari_kamu_m,
    lat: p.latitude,
    lng: p.longitude,
    nearest_stop: p.halte_terdekat?.name ?? null,
  }));
}

// --- Kapan berangkat ke halte (OnTime lewat layanan integrasi) ---
// Layanan integrasi menggabungkan kedatangan bus bis.in dengan waktu perjalanan ke halte dari OnTime.
// Butuh login (token). Semua hitungan dilakukan server; di sini hanya mengganti nama field.
// mode: 'jalan' | 'motor' | 'mobil'
// -> { travel: { distance_m, minutes, source: 'ontime' | 'perkiraan' },
//      buses: [{ bus_id, plate, route_id, eta_minutes, arrive_at, leave_by, leave_in_minutes }] }
export const DEPARTURE_MODES = ['jalan', 'motor', 'mobil'];
/** @param {string} stopId @param {{ lat: number, lng: number, mode?: string }} opts */
export const getDeparturePlan = (stopId, opts) =>
  USE_MOCK_MAP ? mock.getDeparturePlan(stopId, opts) : fetchDeparturePlan(stopId, opts);

// Server mengirim waktu WIB, contoh "2026-12-10T08:15:00+07:00" -> ambil "08:15".
const clockOf = (iso) => (typeof iso === 'string' ? iso.slice(11, 16) : null);

export async function fetchDeparturePlan(stopId, { lat, lng, mode = 'jalan' } = {}) {
  const query = `stop_id=${id(stopId)}&lat=${lat}&lng=${lng}&moda=${id(mode)}`;
  let res;
  try {
    res = await request(`/berangkat-ke-halte?${query}`, {
      baseUrl: INTEGRASI_URL,
      timeoutMs: SLOW_TIMEOUT_MS,
      headers: authToken ? { Authorization: authToken } : {},
    });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      throw new ApiError('Sesi habis. Masuk lagi untuk menghitung waktu berangkat.', 401);
    }
    throw e;
  }
  const trip = res.perjalanan_ke_halte ?? {};
  return {
    travel: {
      distance_m: trip.jarak_m ?? null,
      minutes: trip.menit ?? null,
      source: trip.sumber === 'ontime' ? 'ontime' : 'perkiraan',
    },
    buses: (res.bus ?? []).map((b) => ({
      bus_id: b.bus_id,
      plate: b.plate,
      route_id: b.rute?.code ?? null,
      eta_minutes: b.eta_menit,
      arrive_at: clockOf(b.tiba_di_halte),
      leave_by: clockOf(b.berangkat_paling_lambat),
      leave_in_minutes: b.berangkat_dalam_menit,
    })),
  };
}

// --- Peta tematik ---
// budaya/alam/kuliner/hiburan/belanja -> atraksi DELIGHT lewat backend kita.
// minimarket (Alfamart & Indomaret) dan spbu -> OpenStreetMap lewat Overpass API (publik, tanpa kunci).
// traffic (macet & banjir) -> OnTime, belum tersedia (kunci API OnTime belum ada di backend).
// -> [{ id, name, category, lat, lng, distance_m }]
const OVERPASS_URLS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const OVERPASS_FILTERS = {
  minimarket: ['["brand"~"Alfamart|Indomaret"]', '["name"~"Alfamart|Indomaret"]'],
  spbu: ['["amenity"="fuel"]'],
};

/** @param {string} theme @param {{ lat?: number, lng?: number }} [center] */
export const getThemePlaces = (theme, center = {}) =>
  USE_MOCK_ATTRACTIONS ? mock.getThemePlaces(theme) : fetchThemePlaces(theme, center);

export async function fetchThemePlaces(theme, center = {}) {
  if (theme === 'traffic') {
    throw new ApiError('Data macet & banjir belum tersedia (menunggu API OnTime).', 503);
  }
  const lat = center.lat ?? DEFAULT_CENTER.lat;
  const lng = center.lng ?? DEFAULT_CENTER.lng;
  if (!OVERPASS_FILTERS[theme]) {
    return (await fetchAttractions({ lat, lng, category: theme })).map((p) => ({ ...p }));
  }
  const around = `(around:3000,${lat},${lng})`;
  const query = `[out:json][timeout:15];(${OVERPASS_FILTERS[theme].map((f) => `nwr${around}${f};`).join('')});out center 60;`;
  let data = null;
  for (const url of OVERPASS_URLS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(url, {
        method: 'POST',
        body: `data=${encodeURIComponent(query)}`,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
      const body = res.ok ? await res.json().catch(() => null) : null;
      if (body && Array.isArray(body.elements)) {
        data = body;
        break;
      }
    } catch {
      // coba alamat berikutnya
    }
  }
  if (!data) throw new ApiError('Data OpenStreetMap belum bisa dimuat. Coba lagi nanti.', 503);
  const rad = (d) => (d * Math.PI) / 180;
  const meters = (aLat, aLng, bLat, bLng) =>
    6371000 * 2 * Math.asin(Math.sqrt(Math.sin(rad(bLat - aLat) / 2) ** 2 +
      Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2));
  const seen = new Set();
  return data.elements
    .map((el) => {
      const pLat = el.lat ?? el.center?.lat;
      const pLng = el.lon ?? el.center?.lon;
      if (typeof pLat !== 'number' || typeof pLng !== 'number') return null;
      const tags = el.tags ?? {};
      const fallback = theme === 'spbu' ? 'SPBU' : 'Minimarket';
      return {
        id: `${el.type}${el.id}`,
        name: tags.name || tags.brand || fallback,
        category: theme,
        lat: pLat,
        lng: pLng,
        distance_m: Math.round(meters(lat, lng, pLat, pLng)),
      };
    })
    .filter((p) => p && !seen.has(p.id) && seen.add(p.id))
    .sort((a, b) => a.distance_m - b.distance_m);
}

// --- Laporan dan keluhan (menu Akun) ---
// Backend belum punya endpoint untuk ini, jadi sementara hanya data contoh.
// -> { id }
export const postReport = (data) => mock.postReport(data);

const ApiService = {
  login,
  getBuses,
  getAnalytics,
  getRoutes,
  getMapRoutes,
  getBusPositions,
  getArrivals,
  getFleet,
  getDeviceSetup,
  getAttractions,
  getThemePlaces,
  postReport,
  setAuthToken,
  postBoarding,
  postAlighting,
};
export default ApiService;
