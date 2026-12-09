const BUS_FACTOR = 1.2
const MAKS_BUS_ONTIME = 5
const ANGGARAN_ONTIME_MS = 9000
const TIMEOUT_ONTIME_MAKS_DETIK = 8
const TIMEOUT_ONTIME_MIN_DETIK = 2
const MAKS_CACHE = 200
const KUNCI_INDEKS = "integrasi:__indeks"
const MODA = {
  jalan: { vehicle: "walk", kmh: 4.5 },
  motor: { vehicle: "motorcycle", kmh: 25 },
  mobil: { vehicle: "car", kmh: 20 },
}
const FAKTOR_BELOK = 1.3
const BUFFER_MENIT = 2
const MAKS_BUS_BERANGKAT = 3
const MAKS_RENCANA_MS = 7 * 24 * 3600 * 1000

function alamat(nama, bawaan) {
  const v = $os.getenv(nama)
  return v ? v.replace(/\/+$/, "") : bawaan
}

function mitra() {
  return {
    ontimeBase: alamat("ONTIME_BASE", "https://duotrio.stei.fun/api"),
    ontimeKey: $os.getenv("ONTIME_KEY"),
    delightBase: alamat("DELIGHT_BASE", "https://sabeb.stei.fun/api"),
    delightKey: $os.getenv("DELIGHT_KEY"),
    internal: alamat("BISIN_INTERNAL", "http://127.0.0.1:8090"),
  }
}

function ada(v) {
  return v !== null && v !== undefined
}

function angka() {
  for (let i = 0; i < arguments.length; i++) {
    const v = arguments[i]
    const n = Number(v)
    if (ada(v) && v !== "" && isFinite(n)) return n
  }
  return null
}

function simpanCache(store, kunci, nilai) {
  let indeks = []
  try {
    indeks = JSON.parse(store.get(KUNCI_INDEKS) || "[]")
  } catch (_) {}
  indeks = indeks.filter((k) => k !== kunci)
  indeks.push(kunci)
  while (indeks.length > MAKS_CACHE) {
    store.remove(indeks.shift())
  }
  store.set(KUNCI_INDEKS, JSON.stringify(indeks))
  store.set(kunci, nilai)
}

function panggil(nama, cacheKey, opsi, segar, ttl, timeoutDetik) {
  const store = $app.store()
  const kunci = "integrasi:" + nama + ":" + cacheKey
  let lama = null
  const simpanan = store.get(kunci)
  if (simpanan) {
    try {
      lama = JSON.parse(simpanan)
    } catch (_) {}
  }
  if (lama && Date.now() - lama.t > ttl * 1000) lama = null
  if (lama && segar > 0 && Date.now() - lama.t < segar * 1000) {
    return { status: "ok", data: lama.data, savedAt: new Date(lama.t).toISOString() }
  }
  const mulai = Date.now()
  try {
    const res = $http.send({
      url: opsi.url,
      method: opsi.method || "GET",
      body: opsi.body || "",
      headers: opsi.headers || {},
      timeout: timeoutDetik,
    })
    if (res.statusCode < 200 || res.statusCode >= 300) throw new Error("HTTP " + res.statusCode)
    console.log(JSON.stringify({ mitra: nama, url: opsi.url, status: res.statusCode, ms: Date.now() - mulai }))
    simpanCache(store, kunci, JSON.stringify({ data: res.json, t: Date.now() }))
    return { status: "ok", data: res.json }
  } catch (err) {
    console.log(JSON.stringify({ mitra: nama, url: opsi.url, error: String((err && err.message) || err), ms: Date.now() - mulai }))
    if (lama) return { status: "cache", data: lama.data, savedAt: new Date(lama.t).toISOString() }
    return { status: "unavailable", data: null }
  }
}

function jarakKm(lat1, lng1, lat2, lng2) {
  const rad = (d) => (d * Math.PI) / 180
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const a = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.pow(Math.sin(dLng / 2), 2)
  return 2 * 6371 * Math.asin(Math.sqrt(a))
}

function semuaHalte(app) {
  return app.findAllRecords("stops").map((s) => ({
    id: s.id,
    name: s.getString("name"),
    latitude: s.getFloat("latitude"),
    longitude: s.getFloat("longitude"),
  }))
}

function halteTerdekat(daftar, lat, lng) {
  let best = null
  daftar.forEach((s) => {
    const km = jarakKm(lat, lng, s.latitude, s.longitude)
    if (!best || km < best.km) best = { id: s.id, name: s.name, latitude: s.latitude, longitude: s.longitude, km: km }
  })
  if (!best) return null
  return { id: best.id, name: best.name, latitude: best.latitude, longitude: best.longitude, jarak_m: Math.round(best.km * 1000) }
}

function koordinat(e) {
  const q = e.request.url.query()
  const latRaw = q.get("lat")
  const lngRaw = q.get("lng")
  const lat = Number(latRaw)
  const lng = Number(lngRaw)
  if (!latRaw || !lngRaw || !isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new BadRequestError("lat dan lng wajib berupa koordinat yang valid")
  }
  return { lat: lat, lng: lng }
}

function toWib(ms) {
  const wib = new Date(ms + 7 * 3600 * 1000)
  return wib.toISOString().slice(0, 19) + "+07:00"
}

function slotTerawal(data) {
  const slots = data && Array.isArray(data.slots) ? data.slots.filter((x) => x && x.departure && ada(x.durationMinutes)) : []
  if (!slots.length) return null
  slots.sort((a, b) => new Date(a.departure) - new Date(b.departure))
  return slots[0]
}

function ambilKedatangan(e, stopId) {
  const m = mitra()
  const headers = {}
  const auth = e.request.header.get("Authorization")
  const key = e.request.header.get("X-API-Key")
  if (auth) headers["Authorization"] = auth
  if (key) headers["X-API-Key"] = key
  const res = $http.send({
    url: m.internal + "/api/bisin/arrivals?stop_id=" + encodeURIComponent(stopId),
    method: "GET",
    headers: headers,
    timeout: 10,
  })
  if (res.statusCode === 401) throw new UnauthorizedError("Butuh login (token) atau X-API-Key kelompok yang aktif")
  if (res.statusCode === 404) throw new NotFoundError("Halte tidak ditemukan")
  if (res.statusCode !== 200) throw new ApiError(502, "Gagal mengambil data kedatangan Bis.In")
  return res.json
}

function etaHalte(e, stopId) {
  const m = mitra()
  const arr = ambilKedatangan(e, stopId)
  const list = arr && arr.arrivals ? arr.arrivals : []

  const dasar = (a) => ({
    bus_id: a.bus_id,
    plate: a.plate,
    rute: a.route,
    okupansi: a.occupancy,
    distance_km: a.distance_km,
    eta_garis_lurus_menit: a.eta_minutes,
    eta_jalan_menit: null,
    eta_menit: a.eta_minutes,
    sumber_eta: "garis_lurus",
    keyakinan: null,
  })

  if (!list.length) {
    return { stop: arr.stop, arrivals: [], sumber: { ontime: "tidak_dipakai" }, pesan: null }
  }
  if (!m.ontimeKey) {
    return {
      stop: arr.stop,
      arrivals: list.map(dasar),
      sumber: { ontime: "unavailable" },
      pesan: "Layanan OnTime belum dikonfigurasi, ETA memakai jarak garis lurus",
    }
  }

  const stop = e.app.findRecordById("stops", stopId)
  const tujuan = [stop.getFloat("latitude"), stop.getFloat("longitude")]
  const target = toWib(Date.now() + 3 * 3600 * 1000)
  const statuses = []
  let putus = false
  const mulaiOntime = Date.now()

  const hasil = list.map((a, i) => {
    const row = dasar(a)
    if (putus || i >= MAKS_BUS_ONTIME) return row
    const sisaDetik = Math.floor((ANGGARAN_ONTIME_MS - (Date.now() - mulaiOntime)) / 1000)
    if (sisaDetik < TIMEOUT_ONTIME_MIN_DETIK) {
      putus = true
      if (!statuses.length) statuses.push("unavailable")
      return row
    }
    let loc = null
    try {
      loc = e.app.findFirstRecordByFilter("bus_locations", "bus = {:b}", { b: a.bus_id })
    } catch (_) {}
    if (!loc) return row
    const asal = [loc.getFloat("latitude"), loc.getFloat("longitude")]
    const r = panggil(
      "OnTime",
      "eta:" + stopId + ":" + a.bus_id + ":" + asal[0].toFixed(3) + "," + asal[1].toFixed(3),
      {
        url: m.ontimeBase + "/predict",
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": m.ontimeKey },
        body: JSON.stringify({ origin: asal, destination: tujuan, vehicle: "car", targetArrival: target }),
      },
      60,
      300,
      Math.min(TIMEOUT_ONTIME_MAKS_DETIK, sisaDetik)
    )
    if (r.status === "unavailable") putus = true
    const slot = r.data ? slotTerawal(r.data) : null
    if (!slot) {
      statuses.push(r.status === "unavailable" ? "unavailable" : "kosong")
      return row
    }
    statuses.push(r.status)
    const menit = Math.max(0, Math.ceil(slot.durationMinutes * BUS_FACTOR))
    return Object.assign({}, row, {
      eta_jalan_menit: menit,
      eta_menit: menit,
      sumber_eta: "ontime",
      keyakinan: slot.confidence || null,
    })
  })

  hasil.sort((x, y) => x.eta_menit - y.eta_menit)

  const ok = statuses.filter((x) => x === "ok").length
  const cache = statuses.filter((x) => x === "cache").length
  let status = "unavailable"
  if (!statuses.length) status = "tidak_dipakai"
  else if (ok === statuses.length) status = "ok"
  else if (ok + cache === statuses.length) status = "cache"
  else if (ok + cache > 0) status = "sebagian"

  let pesan = null
  if (status === "unavailable") pesan = "ETA dari OnTime sedang tidak tersedia, memakai jarak garis lurus"
  else if (status === "sebagian") pesan = "Sebagian ETA memakai jarak garis lurus karena OnTime tidak memberi estimasi"

  return { stop: arr.stop, arrivals: hasil, sumber: { ontime: status }, pesan: pesan }
}

function kondisiSekitar(e) {
  const m = mitra()
  const k = koordinat(e)
  const halte = halteTerdekat(semuaHalte(e.app), k.lat, k.lng)
  const headers = m.delightKey ? { "X-API-Key": m.delightKey } : {}
  const r = panggil(
    "DELIGHT",
    "context:" + k.lat.toFixed(2) + "," + k.lng.toFixed(2),
    { url: m.delightBase + "/context?lat=" + k.lat.toFixed(4) + "&lng=" + k.lng.toFixed(4), headers: headers },
    600,
    1800,
    6
  )
  const d = r.data || {}
  const w = d.weather || null
  const jamDepan = w && Array.isArray(w.hourly_next_6h) && w.hourly_next_6h.length ? w.hourly_next_6h[0] : null
  const bw = d.best_window_6h || null

  return {
    lokasi: d.location ? d.location.label || d.location.display_name || null : null,
    cuaca: w
      ? {
          kondisi: w.condition || null,
          ikon: w.icon || null,
          suhu_c: angka(w.temperature_c),
          terasa_c: angka(w.feels_like_c),
          sedang_hujan: !!w.is_wet,
          peluang_hujan_jam_depan: jamDepan ? angka(jamDepan.precipitation_probability) : null,
          diamati: w.observed_at || null,
        }
      : null,
    saran: d.advisory ? { level: d.advisory.level || null, pesan: d.advisory.message || null } : null,
    waktu_terbaik: bw ? { jam: bw.time || null, kondisi: bw.condition || null, peluang_hujan: angka(bw.precipitation_probability) } : null,
    halte_terdekat: halte,
    sumber: { delight: r.status, diperbarui: r.savedAt || null },
    pesan: r.status === "unavailable" ? "Info cuaca dari DELIGHT TRAVEL sedang tidak tersedia" : null,
  }
}

function bacaTempat(p) {
  const loc = p.location || p.coordinates || p.coord || {}
  const isArr = Array.isArray(loc)
  const lat = angka(p.lat, p.latitude, loc.lat, loc.latitude, isArr ? loc[0] : null)
  const lng = angka(p.lng, p.lon, p.longitude, loc.lng, loc.lon, loc.longitude, isArr ? loc[1] : null)
  const kat = p.category || p.category_key || p.kategori || (Array.isArray(p.categories) ? p.categories[0] : null)
  let id = null
  if (ada(p.id)) id = p.id
  else if (ada(p.place_id)) id = p.place_id
  else if (ada(p.osm_id)) id = p.osm_id
  return {
    id: id,
    nama: p.name || p.title || p.nama || null,
    kategori: kat && typeof kat === "object" ? kat.key || kat.label || null : kat || null,
    latitude: lat,
    longitude: lng,
  }
}

function atraksi(e) {
  const m = mitra()
  const k = koordinat(e)
  const q = e.request.url.query()
  const radius = q.get("radius")
  const category = q.get("category")
  if (radius && !(Number(radius) > 0)) throw new BadRequestError("radius harus angka lebih dari 0 (meter)")

  let url = m.delightBase + "/places/nearby?lat=" + k.lat.toFixed(4) + "&lng=" + k.lng.toFixed(4)
  if (radius) url += "&radius=" + Number(radius)
  if (category) url += "&category=" + encodeURIComponent(category)
  const headers = m.delightKey ? { "X-API-Key": m.delightKey } : {}

  const r = panggil(
    "DELIGHT",
    "nearby:" + k.lat.toFixed(2) + "," + k.lng.toFixed(2) + ":" + (radius || "") + ":" + (category || ""),
    { url: url, headers: headers },
    3600,
    21600,
    15
  )

  const stops = semuaHalte(e.app)
  const d = r.data
  let mentah = []
  if (Array.isArray(d)) mentah = d
  else if (d) mentah = d.places || d.items || d.data || d.results || []
  if (!Array.isArray(mentah)) mentah = []

  const daftar = mentah
    .map(bacaTempat)
    .filter((t) => t.nama && t.latitude !== null && t.longitude !== null)
    .map((t) => {
      const h = halteTerdekat(stops, t.latitude, t.longitude)
      return Object.assign({}, t, {
        jarak_dari_kamu_m: Math.round(jarakKm(k.lat, k.lng, t.latitude, t.longitude) * 1000),
        halte_terdekat: h ? { id: h.id, name: h.name, jarak_m: h.jarak_m } : null,
      })
    })
    .sort((a, b) => a.jarak_dari_kamu_m - b.jarak_dari_kamu_m)
    .slice(0, 30)

  let pesan = null
  if (r.status === "unavailable") pesan = "Daftar atraksi dari DELIGHT TRAVEL sedang tidak tersedia"
  else if (!daftar.length) pesan = "Tidak ada atraksi di sekitar lokasi ini"

  return { atraksi: daftar, sumber: { delight: r.status, diperbarui: r.savedAt || null }, pesan: pesan }
}

function jamMenit(ms) {
  return toWib(ms).slice(11, 16)
}

function bacaTiba(raw) {
  if (!raw) return null
  const t = Date.parse(raw.replace(/ (\d{2}:?\d{2})$/, "+$1"))
  if (!isFinite(t)) throw new BadRequestError("tiba harus waktu ISO 8601, contoh 2026-12-09T08:00:00+07:00")
  if (t <= Date.now()) throw new BadRequestError("tiba harus waktu yang akan datang")
  if (t - Date.now() > MAKS_RENCANA_MS) throw new BadRequestError("tiba paling jauh 7 hari dari sekarang")
  return t
}

function berangkatKeHalte(e) {
  const m = mitra()
  const q = e.request.url.query()
  const stopId = String(q.get("stop_id") || "").trim()
  if (!stopId) throw new BadRequestError("stop_id wajib diisi")
  const namaModa = String(q.get("moda") || "jalan").trim().toLowerCase()
  const moda = MODA[namaModa]
  if (!moda) throw new BadRequestError("moda harus salah satu dari: " + Object.keys(MODA).join(", "))
  const k = koordinat(e)
  const tiba = bacaTiba(String(q.get("tiba") || "").trim())

  const arr = ambilKedatangan(e, stopId)
  const stopRec = e.app.findRecordById("stops", stopId)
  const stop = {
    id: stopRec.id,
    name: stopRec.getString("name"),
    latitude: stopRec.getFloat("latitude"),
    longitude: stopRec.getFloat("longitude"),
  }

  const jarakM = Math.round(jarakKm(k.lat, k.lng, stop.latitude, stop.longitude) * 1000)
  const menitPerkiraan = Math.max(1, Math.ceil(((jarakM / 1000) * FAKTOR_BELOK * 60) / moda.kmh))
  const vehicle = $os.getenv("ONTIME_VEHICLE_" + namaModa.toUpperCase()) || moda.vehicle
  const targetMs = tiba || Date.now() + 3 * 3600 * 1000

  let r = { status: "tidak_dipakai", data: null }
  if (m.ontimeKey) {
    r = panggil(
      "OnTime",
      "berangkat:" + stopId + ":" + namaModa + ":" + k.lat.toFixed(3) + "," + k.lng.toFixed(3) + ":" + Math.floor(targetMs / 900000),
      {
        url: m.ontimeBase + "/predict",
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": m.ontimeKey },
        body: JSON.stringify({
          origin: [k.lat, k.lng],
          destination: [stop.latitude, stop.longitude],
          vehicle: vehicle,
          targetArrival: toWib(targetMs),
        }),
      },
      120,
      600,
      TIMEOUT_ONTIME_MAKS_DETIK
    )
  }

  const slotAwal = r.data ? slotTerawal(r.data) : null
  const dariOntime = !!slotAwal
  const menit = dariOntime ? Math.max(1, Math.ceil(Number(slotAwal.durationMinutes))) : menitPerkiraan
  const perjalanan = {
    jarak_m: jarakM,
    menit: menit,
    sumber: dariOntime ? "ontime" : "perkiraan",
    keyakinan: dariOntime ? slotAwal.confidence || null : null,
  }
  const sumber = { ontime: dariOntime ? r.status : r.status === "tidak_dipakai" ? "tidak_dipakai" : "unavailable" }
  let pesan = null
  if (!m.ontimeKey) pesan = "Layanan OnTime belum dikonfigurasi, waktu perjalanan memakai perkiraan jarak"
  else if (!dariOntime) pesan = "OnTime sedang tidak memberi estimasi, waktu perjalanan memakai perkiraan jarak"

  if (tiba) {
    let slot = []
    let paling = null
    if (dariOntime) {
      slot = r.data.slots
        .filter((x) => x && x.departure && ada(x.durationMinutes))
        .map((x) => ({
          berangkat: toWib(Date.parse(x.departure)),
          menit: Math.max(1, Math.ceil(Number(x.durationMinutes))),
          tepat_waktu: x.meetsTarget !== false,
          keyakinan: x.confidence || null,
        }))
        .sort((a, b) => Date.parse(a.berangkat) - Date.parse(b.berangkat))
      const ls = r.data.latestSafe
      if (ls && ls.departure) paling = Date.parse(ls.departure)
      else {
        const aman = slot.filter((x) => x.tepat_waktu)
        if (aman.length) paling = Date.parse(aman[aman.length - 1].berangkat)
      }
    } else {
      paling = tiba - (menitPerkiraan + BUFFER_MENIT) * 60000
    }
    return {
      mode: "rencana",
      stop: stop,
      moda: namaModa,
      asal: { lat: k.lat, lng: k.lng },
      tiba: toWib(tiba),
      perjalanan_ke_halte: perjalanan,
      berangkat_paling_lambat: paling ? toWib(paling) : null,
      slot: slot,
      saran: paling
        ? "Berangkat paling lambat " + jamMenit(paling) + " supaya tiba di " + stop.name + " jam " + jamMenit(tiba)
        : "Tidak ada waktu berangkat yang masih sempat untuk tiba jam " + jamMenit(tiba),
      sumber: sumber,
      pesan: pesan,
    }
  }

  const sekarang = Date.now()
  const daftar = (arr && arr.arrivals ? arr.arrivals : [])
    .map((a) => {
      const tibaBus = sekarang + Number(a.eta_minutes) * 60000
      const berangkat = tibaBus - (menit + BUFFER_MENIT) * 60000
      const dalam = Math.floor((berangkat - sekarang) / 60000)
      return {
        bus_id: a.bus_id,
        plate: a.plate,
        rute: a.route,
        okupansi: a.occupancy,
        eta_menit: a.eta_minutes,
        tiba_di_halte: toWib(tibaBus),
        berangkat_paling_lambat: toWib(berangkat),
        berangkat_dalam_menit: dalam,
        sempat: dalam >= 0,
      }
    })
    .filter((b) => b.sempat)
    .sort((a, b) => a.eta_menit - b.eta_menit)
    .slice(0, MAKS_BUS_BERANGKAT)

  let saran = "Belum ada bus yang masih terkejar menuju halte ini"
  if (daftar.length) {
    const b = daftar[0]
    saran =
      b.berangkat_dalam_menit === 0
        ? "Berangkat sekarang untuk naik " + b.plate
        : "Berangkat paling lambat " + jamMenit(Date.parse(b.berangkat_paling_lambat)) + " (" + b.berangkat_dalam_menit + " menit lagi) untuk naik " + b.plate
  }

  return {
    mode: "sekarang",
    stop: stop,
    moda: namaModa,
    asal: { lat: k.lat, lng: k.lng },
    perjalanan_ke_halte: perjalanan,
    bus: daftar,
    saran: saran,
    sumber: sumber,
    pesan: pesan,
  }
}

function status() {
  const m = mitra()
  return {
    service: "Bis.In Integrasi",
    status: "ok",
    mitra: { ontime: !!m.ontimeKey, delight: true, delight_pakai_key: !!m.delightKey },
    endpoint: ["/api/integrasi/eta-halte", "/api/integrasi/berangkat-ke-halte", "/api/integrasi/kondisi-sekitar", "/api/integrasi/atraksi"],
  }
}

module.exports = { status, etaHalte, berangkatKeHalte, kondisiSekitar, atraksi }