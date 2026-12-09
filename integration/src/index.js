const TIMEOUT_MS = 6000
const CACHE_TTL = 300
const FRESH_SECONDS = 60
const BUS_FACTOR = 1.2
const DELIGHT_TTL = 1800
const DELIGHT_FRESH = 600
const PLACES_TIMEOUT_MS = 15000
const PLACES_TTL = 21600
const PLACES_FRESH = 3600

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  })

const fail = (status, message) => json(status, { error: message })

async function fetchWithTimeout(url, options = {}, timeoutMs = TIMEOUT_MS) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: ctrl.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function callPartner(name, cacheKey, url, options, ctx, freshFor = 0, ttl = CACHE_TTL, timeoutMs = TIMEOUT_MS) {
  const cache = caches.default
  const key = new Request(`https://cache.bisin/${name}/${encodeURIComponent(cacheKey)}`)
  if (freshFor > 0) {
    const fresh = await cache.match(key)
    if (fresh) {
      const { data, savedAt } = await fresh.json()
      if (Date.now() - new Date(savedAt).getTime() < freshFor * 1000) return { status: "ok", data, savedAt }
    }
  }
  const started = Date.now()
  try {
    const res = await fetchWithTimeout(url, options, timeoutMs)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    console.log(JSON.stringify({ partner: name, url, status: res.status, ms: Date.now() - started }))
    const stored = new Response(JSON.stringify({ data, savedAt: new Date().toISOString() }), {
      headers: { "Cache-Control": `max-age=${ttl}` },
    })
    ctx.waitUntil(cache.put(key, stored))
    return { status: "ok", data }
  } catch (err) {
    console.log(JSON.stringify({ partner: name, url, error: String(err.message || err), ms: Date.now() - started }))
    const hit = await cache.match(key)
    if (hit) {
      const { data, savedAt } = await hit.json()
      return { status: "cache", data, savedAt }
    }
    return { status: "unavailable", data: null, message: `Layanan ${name} sedang tidak tersedia` }
  }
}

async function bisin(env, path) {
  const headers = env.BISIN_KEY ? { "X-API-Key": env.BISIN_KEY } : {}
  const res = await fetchWithTimeout(`${env.BISIN_BASE}${path}`, { headers })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Bis.In HTTP ${res.status}`)
  return res.json()
}

async function getStop(env, stopId) {
  const stop = await bisin(env, `/api/collections/stops/records/${encodeURIComponent(stopId)}`)
  if (!stop) return null
  return { id: stop.id, name: stop.name, latitude: stop.latitude, longitude: stop.longitude }
}

function toWib(date) {
  const wib = new Date(date.getTime() + 7 * 3600 * 1000)
  return wib.toISOString().slice(0, 19) + "+07:00"
}

function nilaiSlot(data) {
  const slots = data && Array.isArray(data.slots) ? data.slots.filter((x) => x && x.departure && x.durationMinutes != null) : []
  if (!slots.length) return null
  slots.sort((a, b) => new Date(a.departure) - new Date(b.departure))
  return slots[0]
}

async function etaHalte(url, env, ctx) {
  const stopId = url.searchParams.get("stop_id")
  if (!stopId) return fail(400, "stop_id wajib diisi")

  const arr = await bisin(env, `/api/bisin/arrivals?stop_id=${encodeURIComponent(stopId)}`)
  if (!arr) return fail(404, "Halte tidak ditemukan")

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

  const list = arr.arrivals || []
  if (!env.ONTIME_BASE || !env.ONTIME_KEY || !list.length) {
    return json(200, {
      stop: arr.stop,
      arrivals: list.map(dasar),
      sumber: { ontime: list.length ? "unavailable" : "tidak_dipakai" },
      pesan: list.length ? "Layanan OnTime belum dikonfigurasi, ETA memakai jarak garis lurus" : null,
    })
  }

  const stop = await getStop(env, stopId)
  const lokasi = await bisin(env, "/api/collections/bus_locations/records?perPage=200")
  const posisi = {}
  ;(lokasi && lokasi.items ? lokasi.items : []).forEach((l) => {
    posisi[l.bus] = [l.latitude, l.longitude]
  })

  const target = toWib(new Date(Date.now() + 3 * 3600 * 1000))
  const statuses = []

  const hasil = await Promise.all(
    list.map(async (a) => {
      const row = dasar(a)
      const asal = posisi[a.bus_id]
      if (!asal) return row
      const body = { origin: asal, destination: [stop.latitude, stop.longitude], vehicle: "car", targetArrival: target }
      const key = `eta:${stopId}:${a.bus_id}:${asal[0].toFixed(3)},${asal[1].toFixed(3)}`
      const r = await callPartner(
        "OnTime",
        key,
        `${env.ONTIME_BASE}/predict`,
        { method: "POST", headers: { "Content-Type": "application/json", "X-API-Key": env.ONTIME_KEY }, body: JSON.stringify(body) },
        ctx,
        FRESH_SECONDS,
      )
      const slot = r.data ? nilaiSlot(r.data) : null
      if (!slot) {
        statuses.push(r.status === "unavailable" ? "unavailable" : "kosong")
        return row
      }
      statuses.push(r.status)
      const menit = Math.max(0, Math.ceil(slot.durationMinutes * BUS_FACTOR))
      return { ...row, eta_jalan_menit: menit, eta_menit: menit, sumber_eta: "ontime", keyakinan: slot.confidence || null }
    }),
  )

  hasil.sort((x, y) => x.eta_menit - y.eta_menit)

  const ok = statuses.filter((x) => x === "ok").length
  const cache = statuses.filter((x) => x === "cache").length
  let status = "unavailable"
  if (!statuses.length) status = "tidak_dipakai"
  else if (ok === statuses.length) status = "ok"
  else if (ok + cache === statuses.length) status = "cache"
  else if (ok + cache > 0) status = "sebagian"

  return json(200, {
    stop: arr.stop,
    arrivals: hasil,
    sumber: { ontime: status },
    pesan:
      status === "unavailable"
        ? "ETA dari OnTime sedang tidak tersedia, memakai jarak garis lurus"
        : status === "sebagian"
          ? "Sebagian ETA memakai jarak garis lurus karena OnTime tidak memberi estimasi"
          : null,
  })
}

function jarakKm(lat1, lng1, lat2, lng2) {
  const rad = (d) => (d * Math.PI) / 180
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(a))
}

async function kondisiSekitar(url, env, ctx) {
  const latRaw = url.searchParams.get("lat")
  const lngRaw = url.searchParams.get("lng")
  const lat = Number(latRaw)
  const lng = Number(lngRaw)
  if (latRaw === null || lngRaw === null || !isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return fail(400, "lat dan lng wajib berupa koordinat yang valid")
  }

  const stops = await bisin(env, "/api/collections/stops/records?perPage=200")
  let halte = null
  ;(stops && stops.items ? stops.items : []).forEach((s) => {
    const km = jarakKm(lat, lng, s.latitude, s.longitude)
    if (!halte || km < halte.km) halte = { id: s.id, name: s.name, latitude: s.latitude, longitude: s.longitude, km }
  })
  const halteTerdekat = halte
    ? { id: halte.id, name: halte.name, latitude: halte.latitude, longitude: halte.longitude, jarak_m: Math.round(halte.km * 1000) }
    : null

  if (!env.DELIGHT_BASE) {
    return json(200, { lokasi: null, cuaca: null, saran: null, waktu_terbaik: null, halte_terdekat: halteTerdekat, sumber: { delight: "unavailable" }, pesan: "Layanan DELIGHT TRAVEL belum dikonfigurasi" })
  }

  const q = `lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}`
  const headers = env.DELIGHT_KEY ? { "X-API-Key": env.DELIGHT_KEY } : {}
  const r = await callPartner(
    "DELIGHT TRAVEL",
    `context:${lat.toFixed(2)},${lng.toFixed(2)}`,
    `${env.DELIGHT_BASE}/context?${q}`,
    { headers },
    ctx,
    DELIGHT_FRESH,
    DELIGHT_TTL,
  )

  const d = r.data || {}
  const w = d.weather || null
  const jamDepan = w && Array.isArray(w.hourly_next_6h) && w.hourly_next_6h.length ? w.hourly_next_6h[0] : null

  return json(200, {
    lokasi: d.location ? d.location.label || d.location.display_name || null : null,
    cuaca: w
      ? {
          kondisi: w.condition || null,
          ikon: w.icon || null,
          suhu_c: w.temperature_c ?? null,
          terasa_c: w.feels_like_c ?? null,
          sedang_hujan: !!w.is_wet,
          peluang_hujan_jam_depan: jamDepan ? jamDepan.precipitation_probability ?? null : null,
          diamati: w.observed_at || null,
        }
      : null,
    saran: d.advisory ? { level: d.advisory.level || null, pesan: d.advisory.message || null } : null,
    waktu_terbaik: d.best_window_6h
      ? { jam: d.best_window_6h.time || null, kondisi: d.best_window_6h.condition || null, peluang_hujan: d.best_window_6h.precipitation_probability ?? null }
      : null,
    halte_terdekat: halteTerdekat,
    sumber: { delight: r.status, diperbarui: r.savedAt || null },
    pesan: r.status === "unavailable" ? "Info cuaca dari DELIGHT TRAVEL sedang tidak tersedia" : null,
  })
}

function angka(...vals) {
  for (const v of vals) {
    const n = Number(v)
    if (v !== null && v !== undefined && v !== "" && isFinite(n)) return n
  }
  return null
}

function bacaTempat(p) {
  const loc = p.location || p.coordinates || p.coord || {}
  const lat = angka(p.lat, p.latitude, loc.lat, loc.latitude, Array.isArray(loc) ? loc[0] : null)
  const lng = angka(p.lng, p.lon, p.longitude, loc.lng, loc.lon, loc.longitude, Array.isArray(loc) ? loc[1] : null)
  const kategori = p.category || p.category_key || p.kategori || (Array.isArray(p.categories) ? p.categories[0] : null)
  return {
    id: p.id ?? p.place_id ?? p.osm_id ?? null,
    nama: p.name || p.title || p.nama || null,
    kategori: typeof kategori === "object" && kategori ? kategori.key || kategori.label || null : kategori || null,
    latitude: lat,
    longitude: lng,
  }
}

async function atraksi(url, env, ctx) {
  const latRaw = url.searchParams.get("lat")
  const lngRaw = url.searchParams.get("lng")
  const lat = Number(latRaw)
  const lng = Number(lngRaw)
  if (latRaw === null || lngRaw === null || !isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return fail(400, "lat dan lng wajib berupa koordinat yang valid")
  }
  const radius = url.searchParams.get("radius")
  const category = url.searchParams.get("category")
  if (radius !== null && !(Number(radius) > 0)) return fail(400, "radius harus angka lebih dari 0 (meter)")

  const stopsData = await bisin(env, "/api/collections/stops/records?perPage=200")
  const stops = stopsData && stopsData.items ? stopsData.items : []
  const halteTerdekat = (plat, plng) => {
    let best = null
    stops.forEach((s) => {
      const km = jarakKm(plat, plng, s.latitude, s.longitude)
      if (!best || km < best.km) best = { id: s.id, name: s.name, km }
    })
    return best ? { id: best.id, name: best.name, jarak_m: Math.round(best.km * 1000) } : null
  }

  if (!env.DELIGHT_BASE) {
    return json(200, { atraksi: [], sumber: { delight: "unavailable" }, pesan: "Layanan DELIGHT TRAVEL belum dikonfigurasi" })
  }

  const params = new URLSearchParams({ lat: lat.toFixed(4), lng: lng.toFixed(4) })
  if (radius !== null) params.set("radius", String(Number(radius)))
  if (category) params.set("category", category)
  const headers = env.DELIGHT_KEY ? { "X-API-Key": env.DELIGHT_KEY } : {}
  const r = await callPartner(
    "DELIGHT TRAVEL",
    `nearby:${lat.toFixed(2)},${lng.toFixed(2)}:${radius || ""}:${category || ""}`,
    `${env.DELIGHT_BASE}/places/nearby?${params}`,
    { headers },
    ctx,
    PLACES_FRESH,
    PLACES_TTL,
    PLACES_TIMEOUT_MS,
  )

  const d = r.data
  const mentah = Array.isArray(d) ? d : d ? d.places || d.items || d.data || d.results || [] : []
  const daftar = (Array.isArray(mentah) ? mentah : [])
    .map(bacaTempat)
    .filter((t) => t.nama && t.latitude !== null && t.longitude !== null)
    .map((t) => ({
      ...t,
      jarak_dari_kamu_m: Math.round(jarakKm(lat, lng, t.latitude, t.longitude) * 1000),
      halte_terdekat: halteTerdekat(t.latitude, t.longitude),
    }))
    .sort((a, b) => a.jarak_dari_kamu_m - b.jarak_dari_kamu_m)
    .slice(0, 30)

  return json(200, {
    atraksi: daftar,
    sumber: { delight: r.status, diperbarui: r.savedAt || null },
    pesan:
      r.status === "unavailable"
        ? "Daftar atraksi dari DELIGHT TRAVEL sedang tidak tersedia"
        : !daftar.length
          ? "Tidak ada atraksi di sekitar lokasi ini"
          : null,
  })
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" },
      })
    }
    if (request.method !== "GET") return fail(405, "Hanya GET")

    const url = new URL(request.url)
    try {
      switch (url.pathname) {
        case "/":
        case "/health":
          return json(200, {
            service: "Bis.In Integrasi",
            status: "ok",
            mitra: { ontime: !!(env.ONTIME_BASE && env.ONTIME_KEY), delight: !!env.DELIGHT_BASE },
          })
        case "/eta-halte":
          return await etaHalte(url, env, ctx)
        case "/kondisi-sekitar":
          return await kondisiSekitar(url, env, ctx)
        case "/atraksi":
          return await atraksi(url, env, ctx)
        default:
          return fail(404, "Endpoint tidak ditemukan")
      }
    } catch (err) {
      console.log(JSON.stringify({ error: String(err.message || err), path: url.pathname }))
      return fail(502, "Gagal menghubungi Bis.In API")
    }
  },
}