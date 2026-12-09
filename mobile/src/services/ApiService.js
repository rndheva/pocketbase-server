// Satu-satunya pintu untuk semua panggilan jaringan di aplikasi.
// Layar TIDAK boleh memanggil fetch sendiri, harus lewat file ini.
//
// Backend (PocketBase) disambungkan satu fitur per satu fitur:
// - USE_MOCK_LOGIN = false -> Login ke backend sungguhan (true = akun contoh di mockData.js)
// - USE_MOCK_BUSES = false -> Daftar Bus dari backend di BASE_URL (true = data contoh)
// - USE_MOCK_MAP = false -> Peta, rute, posisi bus, kedatangan dari backend (true = data contoh)
// - USE_MOCK_SIMULATOR = false -> Simulator mencatat naik/turun ke backend (true = data contoh)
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

const BASE_URL = 'https://bisin.stei.fun/api';
const TIMEOUT_MS = 10000;

// Nama kategori di backend -> nama status di aplikasi. Batas persennya milik backend.
const STATUS_FROM_CATEGORY = { lengang: 'low', sedang: 'light', ramai: 'medium', penuh: 'high' };

// Pembungkus fetch untuk mode backend sungguhan.
async function request(path, options = {}) {
  // Batalkan kalau server terlalu lama menjawab, supaya loading tidak berputar selamanya.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response;
  let body = null;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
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
// -> [{ stop_id, name, boardings, alightings }] urut dari naik terbanyak
export const getAnalyticsStops = () =>
  USE_MOCK ? mock.getAnalyticsStops() : request('/analytics/stops');
// -> [{ route_id, boardings, alightings, busiest_stop }]
export const getAnalyticsCorridors = () =>
  USE_MOCK ? mock.getAnalyticsCorridors() : request('/analytics/corridors');
// -> { by_hour: [{ hour 0-23, boardings, alightings }] }
export const getAnalyticsHourly = () =>
  USE_MOCK ? mock.getAnalyticsHourly() : request('/analytics/hourly');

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

// Posisi bus. routeId kosong (null) = semua rute. Server belum memberi arah (heading), jadi
// nilainya null dan peta menentukannya sendiri dari gerak bus di sepanjang jalur.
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
        heading: null,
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
// Atraksi sekitar. Sementara data contoh; versi DELIGHT Travel (GET /places/nearby, publik,
// tanpa API key) dibuat di langkah berikutnya. Bentuk datanya sudah sama dengan DELIGHT.
// -> [{ id, name, category, distance_m, lat, lng }]
export const getAttractions = () => mock.getAttractions();

// --- Laporan dan keluhan (menu Akun) ---
// Backend belum punya endpoint untuk ini, jadi sementara hanya data contoh.
// -> { id }
export const postReport = (data) => mock.postReport(data);

const ApiService = {
  login,
  getBuses,
  getAnalyticsStops,
  getAnalyticsCorridors,
  getAnalyticsHourly,
  getRoutes,
  getMapRoutes,
  getBusPositions,
  getArrivals,
  getFleet,
  getDeviceSetup,
  getAttractions,
  postReport,
  setAuthToken,
  postBoarding,
  postAlighting,
};
export default ApiService;
