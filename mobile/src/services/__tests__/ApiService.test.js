let api;
let mockServer;

beforeEach(() => {
  jest.resetModules();
  api = require('../ApiService');
  mockServer = require('../mockServer');
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('login mode contoh (mockServer)', () => {
  it('berhasil dengan akun contoh dan tidak mengirim password ke layar', async () => {
    const res = await mockServer.login('operator@bisin.id', 'operator123');
    expect(res.token).toBeTruthy();
    expect(res.user).toEqual({
      id: 'u3',
      name: 'Andi Operator',
      email: 'operator@bisin.id',
      role: 'operator',
    });
    expect(res.user.password).toBeUndefined();
  });

  it('email tidak peka huruf besar/kecil', async () => {
    const res = await mockServer.login('  PENUMPANG@bisin.id ', 'penumpang123');
    expect(res.user.role).toBe('penumpang');
  });

  it('gagal dengan ApiError 401 kalau kata sandi salah', async () => {
    await expect(mockServer.login('operator@bisin.id', 'salah')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: 'Email atau kata sandi salah.',
    });
  });
});

describe('analitik', () => {
  it('halte diurutkan dari penumpang naik terbanyak', async () => {
    const stops = await mockServer.getAnalyticsStops();
    const naik = stops.map((s) => s.boardings);
    expect(naik).toEqual([...naik].sort((a, b) => b - a));
    expect(stops[0]).toHaveProperty('stop_id');
  });

  it('pola per jam berisi 24 jam (0-23)', async () => {
    const { by_hour } = await mockServer.getAnalyticsHourly();
    expect(by_hour).toHaveLength(24);
    expect(by_hour.map((h) => h.hour)).toEqual([...Array(24).keys()]);
  });
});

describe('Analitik dari backend (aktif)', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
    api.setAuthToken(null);
  });
  const reply = (status, body) => jest.fn(async () => ({ ok: status < 400, status, json: async () => body }));

  it('mengubah nama field backend, mengurutkan halte, dan melengkapi 24 jam', async () => {
    global.fetch = reply(200, {
      per_halte: [
        { stop_id: 's1', nama: 'Halte A', naik: 2, turun: 5 },
        { stop_id: 's2', nama: 'Halte B', naik: 9, turun: 1 },
      ],
      per_rute: [{ route_id: 'A', nama: 'Koridor A', naik: 11, turun: 6, halte_tersibuk: 'Halte B' }],
      per_jam: [{ jam: '07:00', naik: 4, turun: 1 }, { jam: '17:00', naik: 7, turun: 3 }],
    });
    api.setAuthToken('tok');
    const data = await api.getAnalytics();
    expect(global.fetch.mock.calls[0][0]).toBe('https://bisin.stei.fun/api/bisin/analytics');
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('tok');
    expect(data.stops.map((s) => s.name)).toEqual(['Halte B', 'Halte A']);
    expect(data.stops[0]).toMatchObject({ stop_id: 's2', boardings: 9, alightings: 1 });
    expect(data.corridors[0]).toEqual({
      route_id: 'A', name: 'Koridor A', boardings: 11, alightings: 6, busiest_stop: 'Halte B',
    });
    expect(data.hours).toHaveLength(24);
    expect(data.hours[7]).toEqual({ hour: 7, boardings: 4, alightings: 1 });
    expect(data.hours[3]).toEqual({ hour: 3, boardings: 0, alightings: 0 });
  });

  it('data kosong tetap menghasilkan 24 jam kosong', async () => {
    global.fetch = reply(200, { per_halte: [], per_rute: [], per_jam: [] });
    const data = await api.getAnalytics();
    expect(data.stops).toEqual([]);
    expect(data.hours).toHaveLength(24);
  });

  it('403 (bukan operator) diterjemahkan ke pesan yang jelas', async () => {
    global.fetch = reply(403, { message: 'Forbidden' });
    await expect(api.getAnalytics()).rejects.toMatchObject({ status: 403 });
    await expect(api.getAnalytics()).rejects.toThrow('khusus operator');
  });
});

describe('Analitik mode contoh (mockServer)', () => {
  it('getAnalytics berisi halte, koridor, dan 24 jam', async () => {
    const d = await mockServer.getAnalytics();
    expect(d.stops.length).toBeGreaterThan(0);
    expect(d.corridors.length).toBeGreaterThan(0);
    expect(d.hours).toHaveLength(24);
  });
});

describe('occupancyStatus (hitungan backend pura-pura)', () => {
  it.each([
    [0, 40, 'low'],
    [15, 40, 'low'],
    [16, 40, 'light'],
    [27, 40, 'light'],
    [28, 40, 'medium'],
    [39, 40, 'medium'],
    [199, 200, 'medium'],
    [40, 40, 'high'],
  ])('%i/%i penumpang -> %s', (penumpang, kapasitas, status) => {
    expect(mockServer.occupancyStatus(penumpang, kapasitas).status).toBe(status);
  });
});

describe('peta & kedatangan', () => {
  it('daftar rute berisi K1 dan K2 lengkap dengan warna', async () => {
    const routes = await mockServer.getRoutes();
    expect(routes.map((r) => r.route_id)).toEqual(['K1', 'K2']);
    for (const r of routes) expect(r.color).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it('geometri rute K1: 5 halte, garis mengikuti jalan, dan setiap halte ada di garis', async () => {
    const { stops, path } = await mockServer.getRouteGeometry('K1');
    expect(stops).toHaveLength(5);
    expect(path.length).toBeGreaterThan(100);
    for (const s of stops) {
      const dekat = path.some(([lat, lng]) => Math.abs(lat - s.lat) < 1e-4 && Math.abs(lng - s.lng) < 1e-4);
      expect(dekat).toBe(true);
    }
  });

  it('rute yang tidak ada -> ApiError 404', async () => {
    await expect(mockServer.getRouteGeometry('K99')).rejects.toMatchObject({ status: 404 });
  });

  it('posisi bus bergerak seiring waktu', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const before = await mockServer.getBusPositions('K1');
    now.mockReturnValue(1_000_000 + 30_000);
    const after = await mockServer.getBusPositions('K1');
    expect(after[0].bus_id).toBe(before[0].bus_id);
    expect(after[0]).toEqual(
      expect.objectContaining({ passengers: expect.any(Number), capacity: 40 }),
    );
    expect([after[0].lat, after[0].lng]).not.toEqual([before[0].lat, before[0].lng]);
  });

  it('kedatangan diurutkan dari ETA tercepat dan lengkap datanya', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(0);
    const list = await mockServer.getArrivals('S3');
    expect(list.length).toBeGreaterThan(0);
    const eta = list.map((a) => a.eta_minutes);
    expect(eta).toEqual([...eta].sort((a, b) => a - b));
    for (const a of list) {
      expect(a.eta_minutes).toBeGreaterThanOrEqual(0);
      expect(a).toEqual(
        expect.objectContaining({ capacity: 40, status: expect.any(String) }),
      );
    }
    expect(new Set(list.map((a) => a.route_id))).toEqual(new Set(['K1', 'K2']));
  });

  it('jumlah penumpang dari perangkat bus ikut tampil di peta', async () => {
    await mockServer.postAlighting('BDG-102', 'S4', 10);
    const buses = await mockServer.getBusPositions('K1');
    expect(buses.find((b) => b.bus_id === 'BDG-102')).toMatchObject({ passengers: 18, status: 'light' });
  });

  it('halte yang tidak ada -> ApiError 404', async () => {
    await expect(mockServer.getArrivals('S99')).rejects.toMatchObject({ status: 404 });
  });
});

describe('Daftar Bus dari backend (aktif)', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
    jest.useRealTimers();
  });

  const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  const serve = (buses, occupancy) => {
    global.fetch = jest.fn(async (url) =>
      reply({ items: url.includes('/collections/buses/') ? buses : occupancy }),
    );
  };
  const bus = { id: 'b1', plate: 'D 7001 AB', capacity: 30, expand: { route: { code: 'A', name: 'Cicaheum' } } };

  it('menggabungkan bus, rute, dan okupansi', async () => {
    serve([bus], [{ bus: 'lain', current: 9, category: 'penuh' }, { bus: 'b1', current: 21, category: 'ramai' }]);
    expect(await api.fetchBuses()).toEqual([
      { id: 'b1', plate: 'D 7001 AB', route: 'A: Cicaheum', occupancy: 21, capacity: 30, status: 'medium' },
    ]);
    expect(global.fetch.mock.calls[0][0]).toMatch(/^https:\/\/bisin\.stei\.fun\/api\//);
  });

  it.each([
    ['lengang', 'low'],
    ['sedang', 'light'],
    ['ramai', 'medium'],
    ['penuh', 'high'],
  ])('kategori %s -> %s, tanpa dihitung ulang', async (category, status) => {
    serve([bus], [{ bus: 'b1', current: 1, category }]);
    expect((await api.fetchBuses())[0].status).toBe(status);
  });

  it('bus tanpa okupansi dan tanpa rute tetap tampil', async () => {
    serve([{ id: 'b2', plate: 'D 1', capacity: 24 }], []);
    expect((await api.fetchBuses())[0]).toMatchObject({ occupancy: 0, status: 'low', route: 'Rute tidak diketahui' });
  });

  it.each([
    [429, {}, 'Server sedang sibuk. Coba lagi sebentar.'],
    [502, null, 'Terjadi kesalahan pada server.'],
    [200, null, 'Balasan server tidak bisa dibaca.'],
  ])('balasan %i bermasalah -> ApiError', async (status, body, message) => {
    global.fetch = jest.fn(async () => reply(body, status));
    await expect(api.fetchBuses()).rejects.toMatchObject({ name: 'ApiError', status, message });
  });

  it('tanpa internet -> ApiError', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(api.fetchBuses()).rejects.toMatchObject({ name: 'ApiError', message: /Tidak bisa terhubung/ });
  });

  it('server diam 10 detik -> ApiError', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn(
      (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('abort')))),
    );
    const result = expect(api.fetchBuses()).rejects.toMatchObject({ message: /terlalu lama/ });
    await jest.advanceTimersByTimeAsync(10000 + 800 + 10000);
    await result;
  });
});

describe('Ketahanan: retry, cache, dan sesi habis', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  const okRoutes = () =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({ items: [{ id: 'r1', code: 'A', name: 'Cicaheum - Cibeureum' }] }),
    });

  it('GET gagal jaringan sekali lalu berhasil -> dicoba ulang otomatis', async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockImplementation(okRoutes);
    const routes = await api.getRoutes();
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(routes).toHaveLength(1);
  });

  it('POST tidak dicoba ulang agar data tidak tercatat dua kali', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(api.fetchLogin('a@b.co', 'rahasia1')).rejects.toMatchObject({ message: /Tidak bisa terhubung/ });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('daftar rute memakai data terakhir saat server tidak bisa dihubungi', async () => {
    global.fetch = jest.fn(okRoutes);
    const first = await api.getRoutes();
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(api.getRoutes()).resolves.toEqual(first);
  });

  it('tanpa data terakhir, kegagalan tetap dilaporkan', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(api.getRoutes()).rejects.toMatchObject({ name: 'ApiError', status: 0 });
  });

  it('401 pada permintaan bertoken memanggil penangan sesi habis', async () => {
    const handler = jest.fn();
    api.setUnauthorizedHandler(handler);
    api.setAuthToken('jwt-lama');
    global.fetch = jest.fn(async () => ({ ok: false, status: 401, json: async () => ({ message: 'x' }) }));
    await expect(api.fetchAnalytics()).rejects.toMatchObject({ status: 401 });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('atraksi: DELIGHT tidak tersedia -> ApiError dengan pesan dari layanan integrasi', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        atraksi: [],
        sumber: { delight: 'unavailable' },
        pesan: 'Daftar atraksi dari DELIGHT TRAVEL sedang tidak tersedia',
      }),
    }));
    await expect(api.fetchAttractions({ lat: -6.9, lng: 107.6 })).rejects.toMatchObject({
      name: 'ApiError',
      status: 503,
      message: /DELIGHT TRAVEL sedang tidak tersedia/,
    });
  });
});

describe('Login ke backend', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  const record = { id: 'u1', email: 'op@mail.id', name: 'Op', role: 'operator' };

  it('berhasil: bentuk sesi sama dengan mode contoh dan memanggil alamat PocketBase', async () => {
    global.fetch = jest.fn(async () => reply({ token: 'jwt-1', record }));
    const session = await api.fetchLogin('  op@mail.id ', 'rahasia123');
    expect(session).toEqual({ token: 'jwt-1', user: { id: 'u1', name: 'Op', email: 'op@mail.id', role: 'operator' } });
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe('https://bisin.stei.fun/api/collections/users/auth-with-password');
    expect(JSON.parse(options.body)).toEqual({ identity: 'op@mail.id', password: 'rahasia123' });
  });

  it('nama kosong -> memakai bagian depan email', async () => {
    global.fetch = jest.fn(async () => reply({ token: 't', record: { ...record, name: '' } }));
    expect((await api.fetchLogin('op@mail.id', 'x')).user.name).toBe('op');
  });

  it('email/kata sandi salah (400) -> pesan jelas, tanpa memuat password', async () => {
    global.fetch = jest.fn(async () => reply({ message: 'Failed to authenticate.' }, 400));
    const err = await api.fetchLogin('op@mail.id', 'rahasia-salah').catch((e) => e);
    expect(err).toMatchObject({ name: 'ApiError', status: 401, message: 'Email atau kata sandi salah.' });
    expect(err.message).not.toContain('rahasia-salah');
  });

  it('akun tanpa peran / peran asing ditolak (403)', async () => {
    for (const role of ['', 'petugas', undefined]) {
      global.fetch = jest.fn(async () => reply({ token: 't', record: { ...record, role } }));
      await expect(api.fetchLogin('op@mail.id', 'x')).rejects.toMatchObject({ status: 403 });
    }
  });

  it.each([
    [429, 'Server sedang sibuk. Coba lagi sebentar.'],
    [502, 'Terjadi kesalahan pada server.'],
  ])('balasan %i -> ApiError', async (status, message) => {
    global.fetch = jest.fn(async () => reply(null, status));
    await expect(api.fetchLogin('a@b.co', 'x')).rejects.toMatchObject({ status, message });
  });

  it('tanpa internet -> ApiError', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(api.fetchLogin('a@b.co', 'x')).rejects.toMatchObject({ message: /Tidak bisa terhubung/ });
  });
});

describe('Simulator ke backend (operator, aktif)', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

  const bus = { id: 'b1', plate: 'D 7001 AB', capacity: 30, route: 'r1', expand: { route: { code: 'A' } } };
  const stops = [
    { route: 'r1', sequence: 1, expand: { stop: { id: 's1', name: 'Cicaheum', latitude: -6.9, longitude: 107.6 } } },
    { route: 'r1', sequence: 2, expand: { stop: { id: 's2', name: 'Kiaracondong', latitude: -6.92, longitude: 107.64 } } },
    { route: 'r2', sequence: 1, expand: { stop: { id: 's3', name: 'Ledeng', latitude: -6.86, longitude: 107.6 } } },
  ];

  function serve({ trips = [{ id: 't1' }], eventStatus = 200, eventBody } = {}) {
    const posts = [];
    global.fetch = jest.fn(async (url, options = {}) => {
      if (url.includes('/bisin/events')) {
        posts.push({ url, options, body: JSON.parse(options.body) });
        return reply(
          eventBody ?? { duplicate: false, jumlah: 1, current: 8, percentage: 26.7, category: 'lengang' },
          eventStatus,
        );
      }
      if (url.includes('/trips/')) return reply({ items: trips });
      if (url.includes('/buses/records/')) return reply(bus);
      if (url.includes('/buses/')) return reply({ items: [bus] });
      if (url.includes('/occupancy/')) {
        return reply({ items: [{ bus: 'b1', current: 7, percentage: 23.3, category: 'lengang' }] });
      }
      if (url.includes('/route_stops/')) return reply({ items: stops });
      throw new Error('alamat tidak dikenal: ' + url);
    });
    return posts;
  }

  it('getDeviceSetup: bus dan halte per rute dari backend, urutan halte terjaga', async () => {
    serve();
    const { fleet, stopsByRoute } = await api.fetchDeviceSetup();
    expect(fleet).toEqual([
      {
        bus_id: 'b1',
        plate: 'D 7001 AB',
        route_id: 'r1',
        route_code: 'A',
        passengers: 7,
        capacity: 30,
        percent: 23,
        status: 'low',
      },
    ]);
    expect(stopsByRoute.r1.map((s) => s.name)).toEqual(['Cicaheum', 'Kiaracondong']);
    expect(stopsByRoute.r1[0]).toEqual({ id: 's1', name: 'Cicaheum', lat: -6.9, lng: 107.6 });
    expect(stopsByRoute.r2).toHaveLength(1);
  });

  it('tap naik: kirim event board ke trip yang sedang berjalan, pakai token login', async () => {
    api.setAuthToken('token-operator');
    const posts = serve();
    const res = await api.fetchBoarding('b1', 's1');
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe('https://bisin.stei.fun/api/bisin/events');
    expect(posts[0].options.method).toBe('POST');
    expect(posts[0].options.headers.Authorization).toBe('token-operator');
    expect(posts[0].options.headers['X-API-Key']).toBeUndefined();
    expect(posts[0].body).toMatchObject({
      bus_id: 'b1',
      trip_id: 't1',
      stop_id: 's1',
      jenis: 'board',
      jumlah: 1,
    });
    expect(posts[0].body.event_id).toMatch(/^app-/);
    expect(res.bus).toMatchObject({ bus_id: 'b1', passengers: 8, percent: 27, status: 'low' });
    expect(res.stop_id).toBe('s1');
  });

  it('tap turun: jenis alight dengan jumlah yang diisi', async () => {
    api.setAuthToken('t');
    const posts = serve({ eventBody: { current: 4, percentage: 13.3, category: 'lengang' } });
    const res = await api.fetchAlighting('b1', 's2', 3);
    expect(posts[0].body).toMatchObject({ jenis: 'alight', jumlah: 3, stop_id: 's2' });
    expect(res.bus.passengers).toBe(4);
  });

  it('setiap tap memakai event_id berbeda', async () => {
    api.setAuthToken('t');
    const posts = serve();
    await api.fetchBoarding('b1', 's1');
    await api.fetchBoarding('b1', 's1');
    expect(posts[0].body.event_id).not.toBe(posts[1].body.event_id);
  });

  it('kategori ramai dari backend -> status medium, tanpa dihitung ulang', async () => {
    api.setAuthToken('t');
    serve({ eventBody: { current: 22, percentage: 73.3, category: 'ramai' } });
    expect((await api.fetchBoarding('b1', 's1')).bus.status).toBe('medium');
  });

  it('token ditolak (401) -> minta masuk lagi sebagai operator', async () => {
    api.setAuthToken('basi');
    serve({ eventStatus: 401, eventBody: { message: 'Butuh X-API-Key atau login sebagai operator' } });
    await expect(api.fetchBoarding('b1', 's1')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: /Masuk lagi sebagai operator/,
    });
  });

  it('penolakan backend (400) ditampilkan apa adanya', async () => {
    api.setAuthToken('t');
    serve({ eventStatus: 400, eventBody: { message: 'jumlah turun (5) melebihi penumpang di bus (3)' } });
    await expect(api.fetchAlighting('b1', 's1', 5)).rejects.toMatchObject({
      status: 400,
      message: 'jumlah turun (5) melebihi penumpang di bus (3)',
    });
  });

  it('bus tanpa perjalanan berjalan -> 409 dan tidak ada event terkirim', async () => {
    api.setAuthToken('t');
    const posts = serve({ trips: [] });
    await expect(api.fetchBoarding('b1', 's1')).rejects.toMatchObject({ status: 409 });
    expect(posts).toHaveLength(0);
  });

  it('id bus aneh ditolak sebelum menyentuh jaringan', async () => {
    global.fetch = jest.fn();
    await expect(api.fetchBoarding("x' || 1=1 || '", 's1')).rejects.toMatchObject({ status: 400 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('tanpa internet -> ApiError', async () => {
    api.setAuthToken('t');
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(api.fetchBoarding('b1', 's1')).rejects.toMatchObject({ message: /Tidak bisa terhubung/ });
    await new Promise((resolve) => setTimeout(resolve, 1000));
  });
});

describe('Simulator mode contoh (mockServer)', () => {
  it('getDeviceSetup: 5 bus dan halte untuk tiap rute, tanpa internet', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    const { fleet, stopsByRoute } = await mockServer.getDeviceSetup();
    expect(fleet).toHaveLength(5);
    expect(Object.keys(stopsByRoute).sort()).toEqual(['K1', 'K2']);
    expect(stopsByRoute.K1.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('Peta dari backend (aktif)', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  const ROADS = require('../routeRoads.json');

  const routes = [
    { id: 'r1', code: 'A', name: 'Cicaheum - Cibeureum', color: '#1E88E5', wilayah: 'kota' },
    { id: 'r2', code: 'D', name: 'Leuwipanjang – Soreang', color: '#8E24AA', wilayah: 'selatan' },
    { id: 'r3', code: 'Z', name: 'Rute Baru - Ujung', color: '#000000', wilayah: 'barat' },
  ];
  const stop = (id, name, lat, lng) => ({ id, name, latitude: lat, longitude: lng });
  const routeStops = [
    { route: 'r1', sequence: 1, expand: { stop: stop('s1', 'Terminal Cicaheum', -6.9013, 107.6582) } },
    { route: 'r1', sequence: 2, expand: { stop: stop('s2', 'Kiaracondong', -6.923, 107.646) } },
    { route: 'r2', sequence: 1, expand: { stop: stop('s3', 'Leuwipanjang', -6.9449, 107.5961) } },
    { route: 'r3', sequence: 1, expand: { stop: stop('s4', 'Titik 1', -6.9, 107.6) } },
    { route: 'r3', sequence: 2, expand: { stop: stop('s5', 'Titik 2', -6.91, 107.61) } },
  ];
  const buses = [
    { id: 'b1', plate: 'D 7001 AB', capacity: 30, route: 'r1', expand: { route: routes[0] } },
    { id: 'b2', plate: 'D 7301 GH', capacity: 30, route: 'r2', expand: { route: routes[1] } },
    { id: 'b3', plate: 'D 0000 XX', capacity: 30, route: 'rx' },
  ];
  const locations = [
    { bus: 'b1', latitude: -6.91, longitude: 107.65 },
    { bus: 'b2', latitude: -6.95, longitude: 107.6 },
    { bus: 'b3', latitude: -6.9, longitude: 107.6 },
    { bus: 'hilang', latitude: -6.9, longitude: 107.6 },
  ];
  const occupancy = [
    { bus: 'b1', current: 22, category: 'ramai' },
    { bus: 'b2', current: 31, category: 'penuh' },
  ];

  function serve() {
    global.fetch = jest.fn(async (url, options = {}) => {
      if (url.includes('/routes/')) return reply({ items: routes });
      if (url.includes('/route_stops/')) return reply({ items: routeStops });
      if (url.includes('/bus_locations/')) return reply({ items: locations });
      if (url.includes('/buses/')) return reply({ items: buses });
      if (url.includes('/occupancy/')) return reply({ items: occupancy });
      if (url.includes('/bisin/arrivals')) {
        return reply({
          stop: { id: 's2' },
          arrivals: [
            {
              bus_id: 'b1',
              plate: 'D 7001 AB',
              route: { code: 'A', name: 'Cicaheum - Cibeureum' },
              eta_minutes: 4,
              occupancy: { current: 22, capacity: 30, percentage: 73.3, category: 'ramai' },
            },
          ],
        });
      }
      throw new Error('alamat tidak dikenal: ' + url);
    });
  }

  it('getRoutes: kode rute jadi route_id, tujuan diambil dari nama rute', async () => {
    serve();
    const result = await api.getRoutes();
    expect(result.map((r) => r.route_id)).toEqual(['A', 'D', 'Z']);
    expect(result[0]).toMatchObject({ name: 'Cicaheum - Cibeureum', destination: 'Cibeureum', wilayah: 'kota' });
    expect(result[1].destination).toBe('Soreang');
  });

  it('getMapRoutes: halte berurutan dan jalur mengikuti jalan dari routeRoads.json', async () => {
    serve();
    const result = await api.getMapRoutes();
    const a = result.find((r) => r.route_id === 'A');
    expect(a.stops.map((s) => s.name)).toEqual(['Terminal Cicaheum', 'Kiaracondong']);
    expect(a.stops[0]).toEqual({ id: 's1', name: 'Terminal Cicaheum', lat: -6.9013, lng: 107.6582 });
    expect(a.path).toEqual(ROADS.routes.A);
    expect(a.path.length).toBeGreaterThan(a.stops.length);
  });

  it('getMapRoutes: rute baru tanpa jalur -> garis lurus antar halte', async () => {
    serve();
    const z = (await api.getMapRoutes()).find((r) => r.route_id === 'Z');
    expect(z.path).toEqual([
      [-6.9, 107.6],
      [-6.91, 107.61],
    ]);
  });

  it('jalur bawaan: tiap rute A-D ada, berisi titik lat/lng dalam wilayah Bandung', () => {
    for (const code of ['A', 'B', 'C', 'D']) {
      const path = ROADS.routes[code];
      expect(path.length).toBeGreaterThan(20);
      for (const [lat, lng] of path) {
        expect(lat).toBeGreaterThan(-7.2);
        expect(lat).toBeLessThan(-6.7);
        expect(lng).toBeGreaterThan(107.3);
        expect(lng).toBeLessThan(107.8);
      }
    }
  });

  it('getBusPositions: semua rute, status dari backend, heading dikosongkan', async () => {
    serve();
    const result = await api.getBusPositions();
    expect(result).toEqual([
      {
        bus_id: 'b1',
        plate: 'D 7001 AB',
        route_id: 'A',
        lat: -6.91,
        lng: 107.65,
        heading: null,
        status: 'medium',
        passengers: 22,
        capacity: 30,
      },
      expect.objectContaining({ bus_id: 'b2', route_id: 'D', status: 'high', passengers: 31 }),
    ]);
  });

  it('getBusPositions: satu rute saja', async () => {
    serve();
    const result = await api.getBusPositions('D');
    expect(result.map((b) => b.bus_id)).toEqual(['b2']);
  });

  it('getArrivals: kirim token login, hasil diterjemahkan ke bentuk layar', async () => {
    api.setAuthToken('token-user');
    serve();
    const result = await api.getArrivals('s2');
    expect(global.fetch.mock.calls[0][0]).toBe('https://bisin.stei.fun/api/bisin/arrivals?stop_id=s2');
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('token-user');
    expect(result).toEqual([
      {
        bus_id: 'b1',
        plate: 'D 7001 AB',
        route_id: 'A',
        eta_minutes: 4,
        destination: 'Cibeureum',
        passengers: 22,
        capacity: 30,
        percent: 73,
        status: 'medium',
      },
    ]);
  });

  it('getArrivals: token ditolak (401) -> minta masuk lagi', async () => {
    global.fetch = jest.fn(async () => reply({ message: 'Butuh login' }, 401));
    await expect(api.getArrivals('s2')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: /Masuk lagi/,
    });
  });

  it('server bermasalah -> ApiError', async () => {
    global.fetch = jest.fn(async () => reply(null, 502));
    await expect(api.getMapRoutes()).rejects.toMatchObject({ name: 'ApiError', status: 502 });
    await expect(api.getBusPositions()).rejects.toMatchObject({ name: 'ApiError', status: 502 });
    await new Promise((resolve) => setTimeout(resolve, 1000));
  });
});

describe('Peta mode contoh (mockServer)', () => {
  it('getMapRoutes: rute dengan halte dan jalur, tanpa internet', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    const result = await mockServer.getMapRoutes();
    expect(result.map((r) => r.route_id)).toEqual(['K1', 'K2']);
    for (const r of result) {
      expect(r.stops.length).toBeGreaterThan(0);
      expect(r.path.length).toBeGreaterThan(r.stops.length);
      expect(r.wilayah).toBeTruthy();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('getBusPositions tanpa rute = semua bus, dengan plat', async () => {
    const all = await mockServer.getBusPositions();
    expect(all).toHaveLength(5);
    expect(all.every((b) => typeof b.plate === 'string' && typeof b.heading === 'number')).toBe(true);
    expect(await mockServer.getBusPositions('K2')).toHaveLength(2);
  });
});

describe('Beranda: atraksi', () => {
  it('atraksi contoh: bentuk sama dengan GET /places/nearby DELIGHT, terdekat dulu', async () => {
    const places = await mockServer.getAttractions();
    expect(places.length).toBeGreaterThan(0);
    for (const p of places) {
      expect(p).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          name: expect.any(String),
          category: expect.stringMatching(/^(budaya|alam|kuliner|hiburan|belanja)$/),
          distance_m: expect.any(Number),
          lat: expect.any(Number),
          lng: expect.any(Number),
        }),
      );
    }
    const distances = places.map((p) => p.distance_m);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });
});

describe('Atraksi dari backend (aktif)', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });
  const reply = (status, body) => jest.fn(async () => ({ ok: status < 400, status, json: async () => body }));

  it('memanggil layanan integrasi /atraksi dengan kategori dan mengubah nama field', async () => {
    global.fetch = reply(200, {
      atraksi: [
        {
          id: 'n1', nama: 'Sate Pak Ginno', kategori: 'kuliner', latitude: -6.91, longitude: 107.61,
          jarak_dari_kamu_m: 113, halte_terdekat: { id: 'h1', name: 'Alun-alun Bandung', jarak_m: 90 },
        },
      ],
      pesan: null,
    });
    const places = await api.getAttractions({ category: 'kuliner' });
    const url = global.fetch.mock.calls[0][0];
    expect(url).toContain('https://bisin-integrasi.bisin.workers.dev/atraksi?');
    expect(url).toContain('category=kuliner');
    expect(places[0]).toEqual({
      id: 'n1', name: 'Sate Pak Ginno', category: 'kuliner', distance_m: 113,
      lat: -6.91, lng: 107.61, nearest_stop: 'Alun-alun Bandung',
    });
  });

  it('tanpa kategori tidak mengirim parameter category; daftar kosong aman', async () => {
    global.fetch = reply(200, { atraksi: [], pesan: 'Tidak ada atraksi di sekitar lokasi ini' });
    expect(await api.getAttractions()).toEqual([]);
    expect(global.fetch.mock.calls[0][0]).not.toContain('category=');
  });

  it('error server diteruskan sebagai ApiError', async () => {
    global.fetch = reply(500, { message: 'gagal' });
    await expect(api.getAttractions()).rejects.toMatchObject({ status: 500 });
  });
});

describe('Kapan berangkat (OnTime lewat layanan integrasi)', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
    api.setAuthToken(null);
  });
  const reply = (status, body) => jest.fn(async () => ({ ok: status < 400, status, json: async () => body }));

  it('mengirim token + lokasi + moda, lalu mengubah nama field', async () => {
    api.setAuthToken('token-user');
    global.fetch = reply(200, {
      mode: 'sekarang',
      perjalanan_ke_halte: { jarak_m: 650, menit: 9, sumber: 'ontime', keyakinan: 'high' },
      bus: [
        {
          bus_id: 'b1', plate: 'D 7001 AB', rute: { code: 'A', name: 'Cicaheum - Cibeureum' },
          eta_menit: 15, tiba_di_halte: '2026-12-10T08:15:00+07:00',
          berangkat_paling_lambat: '2026-12-10T08:04:00+07:00', berangkat_dalam_menit: 4, sempat: true,
        },
      ],
      saran: 'Berangkat paling lambat 08:04',
      sumber: { ontime: 'ok' },
      pesan: null,
    });
    const plan = await api.getDeparturePlan('s2', { lat: -6.9, lng: 107.6, mode: 'motor' });
    const [url, opts] = global.fetch.mock.calls[0];
    expect(url).toBe('https://bisin-integrasi.bisin.workers.dev/berangkat-ke-halte?stop_id=s2&lat=-6.9&lng=107.6&moda=motor');
    expect(opts.headers).toEqual({ Authorization: 'token-user' });
    expect(plan).toEqual({
      travel: { distance_m: 650, minutes: 9, source: 'ontime' },
      buses: [
        { bus_id: 'b1', plate: 'D 7001 AB', route_id: 'A', eta_minutes: 15, arrive_at: '08:15', leave_by: '08:04', leave_in_minutes: 4 },
      ],
    });
  });

  it('OnTime mati -> tetap jalan dengan perkiraan jarak, daftar bus kosong aman', async () => {
    global.fetch = reply(200, {
      perjalanan_ke_halte: { jarak_m: 400, menit: 6, sumber: 'perkiraan', keyakinan: null },
      bus: [],
      sumber: { ontime: 'unavailable' },
    });
    const plan = await api.getDeparturePlan('s2', { lat: -6.9, lng: 107.6 });
    expect(global.fetch.mock.calls[0][0]).toContain('moda=jalan');
    expect(plan).toEqual({ travel: { distance_m: 400, minutes: 6, source: 'perkiraan' }, buses: [] });
  });

  it('token ditolak (401) -> minta masuk lagi', async () => {
    global.fetch = reply(401, { message: 'Butuh login' });
    await expect(api.getDeparturePlan('s2', { lat: -6.9, lng: 107.6 })).rejects.toMatchObject({
      status: 401,
      message: expect.stringContaining('Masuk lagi'),
    });
  });

  it('mode contoh: bus yang masih terkejar saja, maksimal 3', async () => {
    const stop = (await mockServer.getMapRoutes())[0].stops[1];
    const plan = await mockServer.getDeparturePlan(stop.id, { lat: stop.lat + 0.003, lng: stop.lng });
    expect(plan.travel.source).toBe('perkiraan');
    expect(plan.travel.minutes).toBeGreaterThanOrEqual(1);
    expect(plan.buses.length).toBeLessThanOrEqual(3);
    for (const b of plan.buses) {
      expect(b.leave_in_minutes).toBeGreaterThanOrEqual(0);
      expect(b.leave_by).toMatch(/^\d{2}:\d{2}$/);
    }
    await expect(mockServer.getDeparturePlan(stop.id, { lat: 0, lng: 0, mode: 'pesawat' })).rejects.toMatchObject({ status: 400 });
  });
});

describe('Peta tematik', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('kategori DELIGHT lewat backend kita', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        atraksi: [{ id: 'n1', nama: 'Museum', kategori: 'budaya', latitude: -6.9, longitude: 107.6, jarak_dari_kamu_m: 50 }],
      }),
    }));
    const places = await api.getThemePlaces('budaya');
    expect(global.fetch.mock.calls[0][0]).toContain('bisin-integrasi.bisin.workers.dev/atraksi?');
    expect(global.fetch.mock.calls[0][0]).toContain('category=budaya');
    expect(places[0]).toMatchObject({ id: 'n1', name: 'Museum', category: 'budaya' });
  });

  it('SPBU dari OpenStreetMap (Overpass), terdekat dulu, tanpa duplikat', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        elements: [
          { type: 'node', id: 2, lat: -6.93, lon: 107.61, tags: { name: 'SPBU Jauh' } },
          { type: 'way', id: 3, center: { lat: -6.9216, lon: 107.6072 }, tags: { amenity: 'fuel' } },
          { type: 'way', id: 3, center: { lat: -6.9216, lon: 107.6072 }, tags: { amenity: 'fuel' } },
        ],
      }),
    }));
    const places = await api.getThemePlaces('spbu');
    expect(global.fetch.mock.calls[0][0]).toContain('overpass');
    expect(places.map((p) => p.id)).toEqual(['way3', 'node2']);
    expect(places[0].name).toBe('SPBU');
  });

  it('Overpass gagal di semua alamat -> pesan jelas', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 429, json: async () => null }));
    await expect(api.getThemePlaces('minimarket')).rejects.toMatchObject({ status: 503 });
  });

  it('mode contoh punya titik untuk tema minimarket', async () => {
    const places = await mockServer.getThemePlaces('minimarket');
    expect(places.length).toBeGreaterThan(0);
  });
});

describe('Laporan dan keluhan', () => {
  it('laporan valid diterima, tanpa internet', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    const res = await api.postReport({ category: 'bus', message: 'Bus terlalu penuh di jam sibuk.' });
    expect(res.id).toEqual(expect.any(String));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('nomor laporan bertambah', async () => {
    const a = await api.postReport({ category: 'app', message: 'Aplikasi lambat sekali.' });
    const b = await api.postReport({ category: 'app', message: 'Aplikasi lambat lagi.' });
    expect(a.id).not.toBe(b.id);
  });

  it('laporan tidak valid ditolak (400)', async () => {
    await expect(api.postReport({ category: '', message: 'Pesan yang cukup panjang.' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
    });
    await expect(api.postReport({ category: 'bus', message: 'pendek' })).rejects.toMatchObject({ status: 400 });
  });
});

describe('perangkat bus (mockServer)', () => {
  it('tap naik menambah 1 penumpang dan nomor kartu disamarkan', async () => {
    const res = await mockServer.postBoarding('BDG-101', 'S1');
    expect(res.bus.passengers).toBe(13);
    expect(res.card).toMatch(/^•••• \d{4}$/);
  });

  it('tap naik ditolak (409) kalau bus penuh', async () => {
    await mockServer.postBoarding('BDG-103', 'S1');
    await mockServer.postBoarding('BDG-103', 'S1');
    await expect(mockServer.postBoarding('BDG-103', 'S1')).rejects.toMatchObject({ status: 409 });
  });

  it('turun mengurangi penumpang dan ikut terlihat di getFleet', async () => {
    const res = await mockServer.postAlighting('BDG-102', 'S4', 5);
    expect(res.bus.passengers).toBe(23);
    const fleet = await api.getFleet();
    expect(fleet.find((b) => b.bus_id === 'BDG-102').passengers).toBe(23);
  });

  it.each([0, -2, 1.5, 999])('turun %p ditolak (400)', async (jumlah) => {
    await expect(mockServer.postAlighting('BDG-101', 'S1', jumlah)).rejects.toMatchObject({
      status: 400,
    });
  });

  it('bus yang tidak ada -> ApiError 404', async () => {
    await expect(mockServer.postBoarding('XXX', 'S1')).rejects.toMatchObject({ status: 404 });
  });
});

describe('Daftar Bus mode data contoh (mockServer)', () => {
  it('tanpa internet, dan ikut berubah setelah Simulator dipakai', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    await mockServer.postBoarding('BDG-202', 'S6');
    const buses = await mockServer.getBuses();
    expect(buses).toHaveLength(5);
    expect(buses.find((b) => b.id === 'BDG-202').occupancy).toBe(7);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
