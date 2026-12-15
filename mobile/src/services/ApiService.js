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
const INTEGRASI_URL = 'https://bisin-integrasi.bisin.workers.dev';
const TIMEOUT_MS = 10000;
const SLOW_TIMEOUT_MS = 25000;

const STATUS_FROM_CATEGORY = { lengang: 'low', sedang: 'light', ramai: 'medium', penuh: 'high' };

const RETRY_DELAY_MS = 800;
const RETRY_STATUS = [0, 502, 503, 504];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let onUnauthorized = null;
export const setUnauthorizedHandler = (handler) => {
  onUnauthorized = handler || null;
};

async function request(path, { retries, ...options } = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const attempts = 1 + (retries ?? (method === 'GET' ? 1 : 0));
  for (let attempt = 1; ; attempt++) {
    try {
      return await requestOnce(path, options);
    } catch (e) {
      const retryable = e instanceof ApiError && RETRY_STATUS.includes(e.status);
      if (attempt >= attempts || !retryable) {
        if (e instanceof ApiError && e.status === 401 && options.headers?.Authorization && onUnauthorized) {
          onUnauthorized();
        }
        throw e;
      }
      await wait(RETRY_DELAY_MS);
    }
  }
}

const lastGood = new Map();
async function withCache(key, load) {
  try {
    const value = await load();
    lastGood.set(key, value);
    return value;
  } catch (e) {
    const offline = e instanceof ApiError && (e.status === 0 || e.status >= 500);
    if (offline && lastGood.has(key)) return lastGood.get(key);
    throw e;
  }
}

async function requestOnce(path, { timeoutMs = TIMEOUT_MS, baseUrl = BASE_URL, ...options } = {}) {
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
    body = await response.json().catch(() => null);
  } catch {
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

export const login = (email, password) =>
  USE_MOCK_LOGIN ? mock.login(email, password) : fetchLogin(email, password);

export async function fetchLogin(email, password) {
  const identity = String(email ?? '').trim();
  let res;
  try {
    res = await post('/collections/users/auth-with-password', { identity, password });
  } catch (e) {
    if (e instanceof ApiError && e.status === 400) {
      throw new ApiError('Email atau kata sandi salah.', 401);
    }
    throw e;
  }
  const record = res.record ?? {};
  if (!res.token || (record.role !== 'penumpang' && record.role !== 'operator')) {
    throw new ApiError('Akun ini belum punya peran penumpang atau operator. Hubungi admin.', 403);
  }
  const mail = record.email || identity;
  return {
    token: res.token,
    user: { id: record.id, name: record.name || mail.split('@')[0], email: mail, role: record.role },
  };
}

export const getBuses = () => (USE_MOCK_BUSES ? mock.getBuses() : fetchBuses());

export async function fetchBuses() {
  const [buses, occupancy] = await Promise.all([
    request('/collections/buses/records?expand=route&sort=plate&perPage=500'),
    request('/collections/occupancy/records?perPage=500'),
  ]);
  const occupancyByBus = new Map(occupancy.items.map((o) => [o.bus, o]));

  return buses.items.map((bus) => {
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

export const getAnalytics = () =>
  USE_MOCK_ANALYTICS ? mock.getAnalytics() : withCache('analytics', fetchAnalytics);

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

export const getRoutes = () => (USE_MOCK_MAP ? mock.getRoutes() : withCache('routes', fetchRoutes));

export async function fetchRoutes() {
  const routes = await request('/collections/routes/records?sort=code&perPage=500');
  return routes.items.map(toRoute);
}

export const getMapRoutes = () =>
  USE_MOCK_MAP ? mock.getMapRoutes() : withCache('mapRoutes', fetchMapRoutes);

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

export const getBusPositions = (routeId) =>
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

export const getFleet = () => (USE_MOCK ? mock.getFleet() : request('/fleet'));
export const getDeviceSetup = () =>
  USE_MOCK_SIMULATOR ? mock.getDeviceSetup() : fetchDeviceSetup();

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

const ID_PATTERN = /^[A-Za-z0-9]+$/;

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
    throw e;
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

export const postBoarding = (busId, stopId) =>
  USE_MOCK_SIMULATOR ? mock.postBoarding(busId, stopId) : fetchBoarding(busId, stopId);
export const postAlighting = (busId, stopId, count) =>
  USE_MOCK_SIMULATOR
    ? mock.postAlighting(busId, stopId, count)
    : fetchAlighting(busId, stopId, count);

export const DEFAULT_CENTER = { lat: -6.9215, lng: 107.6071 };
export const getAttractions = (opts = {}) =>
  USE_MOCK_ATTRACTIONS ? mock.getAttractions(opts.category) : fetchAttractions(opts);

export async function fetchAttractions({ lat, lng, category } = {}) {
  const center = { lat: lat ?? DEFAULT_CENTER.lat, lng: lng ?? DEFAULT_CENTER.lng };
  let query = `lat=${center.lat}&lng=${center.lng}&radius=3000`;
  if (category) query += `&category=${id(category)}`;
  const res = await request(`/atraksi?${query}`, {
    timeoutMs: SLOW_TIMEOUT_MS,
    baseUrl: INTEGRASI_URL,
    retries: 0,
  });
  if (res.sumber?.delight === 'unavailable' && !res.atraksi?.length) {
    throw new ApiError(res.pesan || 'Data atraksi dari DELIGHT TRAVEL sedang tidak tersedia. Coba lagi nanti.', 503);
  }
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

export const DEPARTURE_MODES = ['jalan', 'motor', 'mobil'];
export const getDeparturePlan = (stopId, opts) =>
  USE_MOCK_MAP ? mock.getDeparturePlan(stopId, opts) : fetchDeparturePlan(stopId, opts);

const clockOf = (iso) => (typeof iso === 'string' ? iso.slice(11, 16) : null);

export async function fetchDeparturePlan(stopId, { lat, lng, mode = 'jalan' } = {}) {
  const query = `stop_id=${id(stopId)}&lat=${lat}&lng=${lng}&moda=${id(mode)}`;
  let res;
  try {
    res = await request(`/berangkat-ke-halte?${query}`, {
      baseUrl: INTEGRASI_URL,
      timeoutMs: SLOW_TIMEOUT_MS,
      retries: 0,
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

const OVERPASS_URLS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const OVERPASS_FILTERS = {
  minimarket: ['["brand"~"Alfamart|Indomaret"]', '["name"~"Alfamart|Indomaret"]'],
  spbu: ['["amenity"="fuel"]'],
};

export const getThemePlaces = (theme, center = {}) =>
  USE_MOCK_ATTRACTIONS ? mock.getThemePlaces(theme) : fetchThemePlaces(theme, center);

export async function fetchThemePlaces(theme, center = {}) {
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
  getDeparturePlan,
  getThemePlaces,
  postReport,
  setAuthToken,
  setUnauthorizedHandler,
  postBoarding,
  postAlighting,
};
export default ApiService;
