const BUS_FACTOR = 1.2
const MAKS_BUS_ONTIME = 5
const ANGGARAN_ONTIME_MS = 9000
const TIMEOUT_ONTIME_MAKS_MS = 8000
const TIMEOUT_ONTIME_MIN_MS = 2000
const TIMEOUT_BISIN_MS = 10000
const MAKS_CACHE = 200
const UMUR_HALTE_MS = 10 * 60 * 1000
const MODA = {
  jalan: { vehicle: "walk", kmh: 4.5 },
  motor: { vehicle: "motorcycle", kmh: 25 },
  mobil: { vehicle: "car", kmh: 20 },
}
const FAKTOR_BELOK = 1.3
const BUFFER_MENIT = 2
const MAKS_BUS_BERANGKAT = 3
const MAKS_RENCANA_MS = 7 * 24 * 3600 * 1000
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Authorization, X-API-Key, Content-Type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
}

const cache = new Map()

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function konfigurasi(env) {
  const bersih = (v, bawaan) => (v ? String(v).replace(/\/+$/, "") : bawaan)
  return {
    env: env,
    bisin: bersih(env.BISIN_BASE, "https://bisin.stei.fun/api"),
    ontimeBase: bersih(env.ONTIME_BASE, "https://duotrio.stei.fun/api"),
    ontimeKey: env.ONTIME_KEY || "",
    delightBase: bersih(env.DELIGHT_BASE, "https://sabeb.stei.fun/api"),
    delightKey: env.DELIGHT_KEY || "",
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

function simpan(kunci, nilai) {
  cache.delete(kunci)
  cache.set(kunci, nilai)
  while (cache.size > MAKS_CACHE) cache.delete(cache.keys().next().value)
}

async function panggil(nama, cacheKey, opsi, segar, ttl, timeoutMs) {
  const kunci = nama + ":" + cacheKey
  let lama = cache.get(kunci) || null
  if (lama && Date.now() - lama.t > ttl * 1000) {
    cache.delete(kunci)
    lama = null
  }
  if (lama && segar > 0 && Date.now() - lama.t < segar * 1000) {
    return { status: "ok", data: lama.data, savedAt: new Date(lama.t).toISOString() }
  }
  const mulai = Date.now()
  try {
    const res = await fetch(opsi.url, {
      method: opsi.method || "GET",
      headers: opsi.headers || {},
      body: opsi.body,
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) {
      const isi = await res.text().catch(() => "")
      throw new Error("HTTP " + res.status + " " + isi.slice(0, 200))
    }
    const data = await res.json()
    console.log(JSON.stringify({ mitra: nama, url: opsi.url, status: res.status, ms: Date.now() - mulai }))
    simpan(kunci, { data: data, t: Date.now() })
    return { status: "ok", data: data }
  } catch (err) {
    console.log(JSON.stringify({ mitra: nama, url: opsi.url, error: String((err && err.message) || err), ms: Date.now() - mulai }))
    if (lama) return { status: "cache", data: lama.data, savedAt: new Date(lama.t).toISOString() }
    return { status: "unavailable", data: null }
  }
}

async function bisin(c, path, headers) {
  try {
    return await fetch(c.bisin + path, { headers: headers || {}, signal: AbortSignal.timeout(TIMEOUT_BISIN_MS) })
  } catch (_) {
    throw new HttpError(502, "Bis.In API sedang tidak dapat dihubungi")
  }
}

function jarakKm(lat1, lng1, lat2, lng2) {
  const rad = (d) => (d * Math.PI) / 180
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const a = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.pow(Math.sin(dLng / 2), 2)
  return 2 * 6371 * Math.asin(Math.sqrt(a))
}

async function semuaHalte(c, paksa) {
  const kunci = "bisin:halte"
  const lama = cache.get(kunci)
  if (!paksa && lama && Date.now() - lama.t < UMUR_HALTE_MS) return lama.data
  const res = await bisin(c, "/collections/stops/records?perPage=500&fields=id,name,latitude,longitude")
  if (!res.ok) {
    if (lama) return lama.data
    throw new HttpError(502, "Gagal mengambil data halte Bis.In")
  }
  const j = await res.json()
  const data = (j.items || []).map((s) => ({
    id: s.id,
    name: s.name,
    latitude: Number(s.latitude),
    longitude: Number(s.longitude),
  }))
  simpan(kunci, { data: data, t: Date.now() })
  return data
}

async function cariHalte(c, id) {
  let h = (await semuaHalte(c, false)).find((s) => s.id === id)
  if (!h) h = (await semuaHalte(c, true)).find((s) => s.id === id)
  if (!h) throw new HttpError(404, "Halte tidak ditemukan")
  return h
}

async function lokasiBus(c) {
  const res = await bisin(c, "/collections/bus_locations/records?perPage=500&fields=bus,latitude,longitude")
  if (!res.ok) return new Map()
  const j = await res.json()
  return new Map((j.items || []).map((l) => [l.bus, [Number(l.latitude), Number(l.longitude)]]))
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

function koordinat(q) {
  const latRaw = q.get("lat")
  const lngRaw = q.get("lng")
  const lat = Number(latRaw)
  const lng = Number(lngRaw)
  if (!latRaw || !lngRaw || !isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new HttpError(400, "lat dan lng wajib berupa koordinat yang valid")
  }
  return { lat: lat, lng: lng }
}

function toWib(ms) {
  const wib = new Date(ms + 7 * 3600 * 1000)
  return wib.toISOString().slice(0, 19) + "+07:00"
}

function jamMenit(ms) {
  return toWib(ms).slice(11, 16)
}

function slotTerawal(data) {
  const slots = data && Array.isArray(data.slots) ? data.slots.filter((x) => x && x.departure && ada(x.durationMinutes)) : []
  if (!slots.length) return null
  slots.sort((a, b) => new Date(a.departure) - new Date(b.departure))
  return slots[0]
}

async function ambilKedatangan(req, c, stopId) {
  const headers = {}
  const auth = req.headers.get("Authorization")
  const key = req.headers.get("X-API-Key")
  if (auth) headers["Authorization"] = auth
  if (key) headers["X-API-Key"] = key
  const res = await bisin(c, "/bisin/arrivals?stop_id=" + encodeURIComponent(stopId), headers)
  if (res.status === 401) throw new HttpError(401, "Butuh login (token) atau X-API-Key kelompok yang aktif")
  if (res.status === 404) throw new HttpError(404, "Halte tidak ditemukan")
  if (res.status === 429) throw new HttpError(429, "Terlalu banyak permintaan ke Bis.In API, coba lagi sebentar")
  if (res.status !== 200) throw new HttpError(502, "Gagal mengambil data kedatangan Bis.In")
  return await res.json()
}

function wajibStop(q) {
  const stopId = String(q.get("stop_id") || "").trim()
  if (!stopId) throw new HttpError(400, "stop_id wajib diisi")
  return stopId
}

async function etaHalte(req, q, c) {
  const stopId = wajibStop(q)
  const arr = await ambilKedatangan(req, c, stopId)
  const list = arr && arr.arrivals ? arr.arrivals : []

  const dasar = (a) => ({
    bus_id: a.bus_id,
    plate: a.plate,
    rute: a.route,
    okupansi: a.occupancy,
    distance_km: a.distance_km,
    eta_bisin_menit: a.eta_minutes,
    eta_jalan_menit: null,
    eta_menit: a.eta_minutes,
    sumber_eta: "bisin",
    keyakinan: null,
  })

  if (!list.length) {
    return { stop: arr.stop, arrivals: [], sumber: { ontime: "tidak_dipakai" }, pesan: null }
  }
  if (!c.ontimeKey) {
    return {
      stop: arr.stop,
      arrivals: list.map(dasar),
      sumber: { ontime: "unavailable" },
      pesan: "Layanan OnTime belum dikonfigurasi, ETA memakai perhitungan Bis.In",
    }
  }

  const stop = await cariHalte(c, stopId)
  const posisi = await lokasiBus(c)
  const tujuan = [stop.latitude, stop.longitude]
  const target = toWib(Date.now() + 3 * 3600 * 1000)
  const statuses = []
  let putus = false
  const mulai = Date.now()
  const hasil = []

  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    const row = dasar(a)
    if (putus || i >= MAKS_BUS_ONTIME) {
      hasil.push(row)
      continue
    }
    const sisaMs = ANGGARAN_ONTIME_MS - (Date.now() - mulai)
    if (sisaMs < TIMEOUT_ONTIME_MIN_MS) {
      putus = true
      if (!statuses.length) statuses.push("unavailable")
      hasil.push(row)
      continue
    }
    const asal = posisi.get(a.bus_id)
    if (!asal) {
      hasil.push(row)
      continue
    }
    const r = await panggil(
      "OnTime",
      "eta:" + stopId + ":" + a.bus_id + ":" + asal[0].toFixed(3) + "," + asal[1].toFixed(3),
      {
        url: c.ontimeBase + "/predict",
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": c.ontimeKey },
        body: JSON.stringify({ origin: asal, destination: tujuan, vehicle: "car", targetArrival: target }),
      },
      60,
      300,
      Math.min(TIMEOUT_ONTIME_MAKS_MS, sisaMs)
    )
    if (r.status === "unavailable") putus = true
    const slot = r.data ? slotTerawal(r.data) : null
    if (!slot) {
      statuses.push(r.status === "unavailable" ? "unavailable" : "kosong")
      hasil.push(row)
      continue
    }
    statuses.push(r.status)
    const menit = Math.max(0, Math.ceil(slot.durationMinutes * BUS_FACTOR))
    hasil.push(Object.assign({}, row, { eta_jalan_menit: menit, eta_menit: menit, sumber_eta: "ontime", keyakinan: slot.confidence || null }))
  }

  hasil.sort((x, y) => x.eta_menit - y.eta_menit)

  const ok = statuses.filter((x) => x === "ok").length
  const dariCache = statuses.filter((x) => x === "cache").length
  let status = "unavailable"
  if (!statuses.length) status = "tidak_dipakai"
  else if (ok === statuses.length) status = "ok"
  else if (ok + dariCache === statuses.length) status = "cache"
  else if (ok + dariCache > 0) status = "sebagian"

  let pesan = null
  if (status === "unavailable") pesan = "ETA dari OnTime sedang tidak tersedia, memakai perhitungan Bis.In"
  else if (status === "sebagian") pesan = "Sebagian ETA memakai perhitungan Bis.In karena OnTime tidak memberi estimasi"

  return { stop: arr.stop, arrivals: hasil, sumber: { ontime: status }, pesan: pesan }
}

function bacaTiba(raw) {
  if (!raw) return null
  const t = Date.parse(raw.replace(/ (\d{2}:?\d{2})$/, "+$1"))
  if (!isFinite(t)) throw new HttpError(400, "tiba harus waktu ISO 8601, contoh 2026-12-09T08:00:00+07:00")
  if (t <= Date.now()) throw new HttpError(400, "tiba harus waktu yang akan datang")
  if (t - Date.now() > MAKS_RENCANA_MS) throw new HttpError(400, "tiba paling jauh 7 hari dari sekarang")
  return t
}

async function berangkatKeHalte(req, q, c) {
  const stopId = wajibStop(q)
  const namaModa = String(q.get("moda") || "jalan").trim().toLowerCase()
  const moda = MODA[namaModa]
  if (!moda) throw new HttpError(400, "moda harus salah satu dari: " + Object.keys(MODA).join(", "))
  const k = koordinat(q)
  const tiba = bacaTiba(String(q.get("tiba") || "").trim())

  const arr = await ambilKedatangan(req, c, stopId)
  const stop = await cariHalte(c, stopId)

  const jarakM = Math.round(jarakKm(k.lat, k.lng, stop.latitude, stop.longitude) * 1000)
  const menitPerkiraan = Math.max(1, Math.ceil(((jarakM / 1000) * FAKTOR_BELOK * 60) / moda.kmh))
  const vehicle = c.env["ONTIME_VEHICLE_" + namaModa.toUpperCase()] || moda.vehicle
  const targetMs = tiba || Date.now() + 3 * 3600 * 1000

  const ontimeMendukung = namaModa !== "jalan" || !!c.env.ONTIME_VEHICLE_JALAN
  let r = { status: "tidak_dipakai", data: null }
  if (c.ontimeKey && ontimeMendukung) {
    r = await panggil(
      "OnTime",
      "berangkat:" + stopId + ":" + namaModa + ":" + k.lat.toFixed(3) + "," + k.lng.toFixed(3) + ":" + Math.floor(targetMs / 900000),
      {
        url: c.ontimeBase + "/predict",
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": c.ontimeKey },
        body: JSON.stringify({
          origin: [k.lat, k.lng],
          destination: [stop.latitude, stop.longitude],
          vehicle: vehicle,
          targetArrival: toWib(targetMs),
        }),
      },
      120,
      600,
      TIMEOUT_ONTIME_MAKS_MS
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
  if (!c.ontimeKey) pesan = "Layanan OnTime belum dikonfigurasi, waktu perjalanan memakai perkiraan jarak"
  else if (!ontimeMendukung) pesan = "OnTime hanya mendukung motor dan mobil, waktu jalan kaki memakai perkiraan jarak"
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

async function kondisiSekitar(req, q, c) {
  const k = koordinat(q)
  const halte = halteTerdekat(await semuaHalte(c, false), k.lat, k.lng)
  const headers = c.delightKey ? { "X-API-Key": c.delightKey } : {}
  const r = await panggil(
    "DELIGHT",
    "context:" + k.lat.toFixed(2) + "," + k.lng.toFixed(2),
    { url: c.delightBase + "/context?lat=" + k.lat.toFixed(4) + "&lng=" + k.lng.toFixed(4), headers: headers },
    600,
    1800,
    6000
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

async function atraksi(req, q, c) {
  const k = koordinat(q)
  const radius = q.get("radius")
  const category = q.get("category")
  if (radius && !(Number(radius) > 0)) throw new HttpError(400, "radius harus angka lebih dari 0 (meter)")

  let url = c.delightBase + "/places/nearby?lat=" + k.lat.toFixed(4) + "&lng=" + k.lng.toFixed(4)
  if (radius) url += "&radius=" + Number(radius)
  if (category) url += "&category=" + encodeURIComponent(category)
  const headers = c.delightKey ? { "X-API-Key": c.delightKey } : {}

  const r = await panggil(
    "DELIGHT",
    "nearby:" + k.lat.toFixed(2) + "," + k.lng.toFixed(2) + ":" + (radius || "") + ":" + (category || ""),
    { url: url, headers: headers },
    3600,
    21600,
    15000
  )

  const stops = await semuaHalte(c, false)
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

  return {
    atraksi: daftar,
    atribusi: d && d.meta && d.meta.attribution ? d.meta.attribution : "© OpenStreetMap contributors (ODbL)",
    sumber: { delight: r.status, diperbarui: r.savedAt || null },
    pesan: pesan,
  }
}

function status(req, q, c) {
  return {
    service: "Bis.In Integrasi",
    status: "ok",
    lokasi: "Cloudflare Workers",
    bisin: c.bisin,
    mitra: { ontime: !!c.ontimeKey, delight: true, delight_pakai_key: !!c.delightKey },
    endpoint: ["/eta-halte", "/berangkat-ke-halte", "/kondisi-sekitar", "/atraksi", "/health"],
  }
}

const RUTE = {
  "/": status,
  "/health": () => ({ status: "ok" }),
  "/eta-halte": etaHalte,
  "/berangkat-ke-halte": berangkatKeHalte,
  "/kondisi-sekitar": kondisiSekitar,
  "/atraksi": atraksi,
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, CORS),
  })
}

function galat(status, message) {
  return json(status, { status: status, message: message, data: {} })
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })
    if (request.method !== "GET") return galat(405, "Metode tidak didukung")
    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, "").replace(/^\/api\/integrasi/, "") || "/"
    const handler = RUTE[path]
    if (!handler) return galat(404, "Endpoint tidak ditemukan")
    try {
      return json(200, await handler(request, url.searchParams, konfigurasi(env || {})))
    } catch (err) {
      if (err instanceof HttpError) return galat(err.status, err.message)
      console.log(JSON.stringify({ error: String((err && err.stack) || err) }))
      return galat(500, "Terjadi kesalahan pada layanan integrasi")
    }
  },
}
