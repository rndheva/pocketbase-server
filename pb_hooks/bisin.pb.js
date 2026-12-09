// Naik / turun penumpang (idempoten berdasarkan event_id)
routerAdd("POST", "/api/bisin/events", (e) => {
  const key = $os.getenv("BISIN_API_KEY")
  const keyOk = !!key && e.request.header.get("X-API-Key") === key
  const isOperator = (!!e.auth && e.auth.getString("role") === "operator") || e.hasSuperuserAuth()
  if (!keyOk && !isOperator) {
    throw new UnauthorizedError("Butuh X-API-Key atau login sebagai operator")
  }

  const body = e.requestInfo().body

  const eventId = String(body.event_id || "").trim()
  const busId = String(body.bus_id || "").trim()
  const tripId = String(body.trip_id || "").trim()
  const stopId = String(body.stop_id || "").trim()
  const jenis = String(body.jenis || "").trim()
  const jumlah = body.jumlah == null || body.jumlah === "" ? 1 : Number(body.jumlah)

  if (!eventId || !busId || !tripId || !stopId) {
    throw new BadRequestError("event_id, bus_id, trip_id, stop_id wajib diisi")
  }
  if (jenis !== "board" && jenis !== "alight") {
    throw new BadRequestError("jenis harus 'board' atau 'alight'")
  }
  if (!Number.isInteger(jumlah) || jumlah < 1) {
    throw new BadRequestError("jumlah harus bilangan bulat minimal 1")
  }

  const kategori = (p) => (p >= 100 ? "penuh" : p >= 70 ? "ramai" : p >= 40 ? "sedang" : "lengang")

  const findOcc = (app) => {
    try {
      return app.findFirstRecordByFilter("occupancy", "bus = {:b}", { b: busId })
    } catch (_) {
      return null
    }
  }

  let result = null

  e.app.runInTransaction((txApp) => {
    // 1. Idempoten: event_id yang sudah ada tidak dihitung ulang
    let dup = null
    try {
      dup = txApp.findFirstRecordByFilter("passenger_events", "event_id = {:id}", { id: eventId })
    } catch (_) {}
    if (dup) {
      const occ = findOcc(txApp)
      result = {
        duplicate: true,
        bus_id: busId,
        current: occ ? occ.getInt("current") : 0,
        percentage: occ ? occ.getFloat("percentage") : 0,
        category: occ ? occ.getString("category") : "lengang",
      }
      return
    }

    // 2. Validasi bus, trip, dan halte
    let bus, trip
    try {
      bus = txApp.findRecordById("buses", busId)
    } catch (_) {
      throw new BadRequestError("bus tidak ditemukan")
    }
    try {
      trip = txApp.findRecordById("trips", tripId)
    } catch (_) {
      throw new BadRequestError("trip tidak ditemukan")
    }
    if (trip.getString("bus") !== busId) {
      throw new BadRequestError("trip tidak milik bus ini")
    }
    if (trip.getString("status") !== "ongoing") {
      throw new BadRequestError("trip sudah selesai")
    }
    try {
      txApp.findRecordById("stops", stopId)
    } catch (_) {
      throw new BadRequestError("halte tidak ditemukan")
    }

    const capacity = bus.getInt("capacity")
    if (jumlah > capacity) {
      throw new BadRequestError("jumlah melebihi kapasitas bus (" + capacity + ")")
    }

    // 3. Hitung okupansi: sekarang = sebelumnya + naik - turun
    let occ = findOcc(txApp)
    if (!occ) {
      occ = new Record(txApp.findCollectionByNameOrId("occupancy"))
      occ.set("bus", busId)
      occ.set("current", 0)
    }
    let current = occ.getInt("current")
    if (jenis === "board") {
      current += jumlah
    } else {
      if (current <= 0) {
        throw new BadRequestError("tidak ada penumpang di bus, turun ditolak")
      }
      if (jumlah > current) {
        throw new BadRequestError("jumlah turun (" + jumlah + ") melebihi penumpang di bus (" + current + ")")
      }
      current -= jumlah
    }

    const percentage = Math.round((current / capacity) * 1000) / 10

    occ.set("trip", tripId)
    occ.set("current", current)
    occ.set("percentage", percentage)
    occ.set("category", kategori(percentage))
    txApp.save(occ)

    // 4. Catat event
    const evCol = txApp.findCollectionByNameOrId("passenger_events")
    const waktu = new Date().toISOString()
    for (let i = 1; i <= jumlah; i++) {
      const ev = new Record(evCol)
      ev.set("event_id", i === 1 ? eventId : eventId + "#" + i)
      ev.set("bus", busId)
      ev.set("trip", tripId)
      ev.set("stop", stopId)
      ev.set("jenis", jenis)
      ev.set("waktu", waktu)
      txApp.save(ev)
    }

    result = {
      duplicate: false,
      bus_id: busId,
      jumlah: jumlah,
      current: current,
      percentage: percentage,
      category: kategori(percentage),
    }
  })

  return e.json(200, result)
})

// Posisi GPS terakhir bus (satu record per bus, di-update terus)
routerAdd("POST", "/api/bisin/location", (e) => {
  const key = $os.getenv("BISIN_API_KEY")
  if (!key || e.request.header.get("X-API-Key") !== key) {
    throw new UnauthorizedError("API key salah atau tidak ada")
  }

  const body = e.requestInfo().body

  const busId = String(body.bus_id || "").trim()
  const lat = Number(body.latitude)
  const lng = Number(body.longitude)

  if (!busId) throw new BadRequestError("bus_id wajib diisi")
  if (body.latitude == null || body.longitude == null || !isFinite(lat) || !isFinite(lng)) {
    throw new BadRequestError("latitude dan longitude wajib berupa angka")
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new BadRequestError("koordinat di luar rentang")
  }

  let bus = null
  try {
    bus = e.app.findRecordById("buses", busId)
  } catch (_) {
    throw new BadRequestError("bus tidak ditemukan")
  }

  const rute = require(`${__hooks}/rute_lib.js`)

  let rec = null
  try {
    rec = e.app.findFirstRecordByFilter("bus_locations", "bus = {:b}", { b: busId })
  } catch (_) {}
  if (!rec) {
    rec = new Record(e.app.findCollectionByNameOrId("bus_locations"))
    rec.set("bus", busId)
  } else {
    const latLama = rec.getFloat("latitude")
    const lngLama = rec.getFloat("longitude")
    if (rute.jarakKm(latLama, lngLama, lat, lng) > 0.005) {
      rec.set("heading", rute.arahDerajat(latLama, lngLama, lat, lng))
      let stops = []
      try {
        stops = rute.halteRute(e.app, bus.getString("route"))
      } catch (_) {}
      const arah = rute.arahGerak(stops, latLama, lngLama, lat, lng)
      if (arah !== 0) rec.set("arah", arah)
    }
  }
  if (body.heading != null && body.heading !== "" && isFinite(Number(body.heading))) {
    rec.set("heading", ((Number(body.heading) % 360) + 360) % 360)
  }
  rec.set("latitude", lat)
  rec.set("longitude", lng)
  if (body.speed != null && isFinite(Number(body.speed))) {
    rec.set("speed", Number(body.speed))
  }
  e.app.save(rec)

  return e.json(200, { ok: true })
})

// Perkiraan kedatangan bus di sebuah halte (butuh login atau key kelompok)
routerAdd("GET", "/api/bisin/arrivals", (e) => {
  const kunci = e.request.header.get("X-API-Key")
  let mitraOk = false
  if (kunci) {
    try {
      e.app.findFirstRecordByFilter("api_keys", "key = {:k} && aktif = true", { k: kunci })
      mitraOk = true
    } catch (_) {}
  }
  if (!e.auth && !mitraOk) {
    throw new UnauthorizedError("Butuh login (token) atau X-API-Key kelompok yang aktif")
  }

  const stopId = String(e.request.url.query().get("stop_id") || "").trim()
  if (!stopId) throw new BadRequestError("stop_id wajib diisi")

  let stop
  try {
    stop = e.app.findRecordById("stops", stopId)
  } catch (_) {
    throw new NotFoundError("halte tidak ditemukan")
  }
  const stopLat = stop.getFloat("latitude")
  const stopLng = stop.getFloat("longitude")

  const first = (col, filter, params) => {
    try {
      return e.app.findFirstRecordByFilter(col, filter, params)
    } catch (_) {
      return null
    }
  }

  // jarak garis lurus (km)
  const haversine = (lat1, lng1, lat2, lng2) => {
    const R = 6371
    const rad = (d) => (d * Math.PI) / 180
    const dLat = rad(lat2 - lat1)
    const dLng = rad(lng2 - lng1)
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
    return 2 * R * Math.asin(Math.sqrt(a))
  }

  const rute = require(`${__hooks}/rute_lib.js`)
  const MAKS_UMUR_LOKASI_MENIT = 10
  const haltePerRute = {}

  // rute yang melewati halte ini
  const links = e.app.findRecordsByFilter("route_stops", "stop = {:s}", "", 100, 0, { s: stopId })
  const arrivals = []

  links.forEach((link) => {
    const routeId = link.getString("route")
    const route = e.app.findRecordById("routes", routeId)
    const trips = e.app.findRecordsByFilter(
      "trips",
      "route = {:r} && status = 'ongoing'",
      "",
      100,
      0,
      { r: routeId }
    )

    trips.forEach((trip) => {
      const busId = trip.getString("bus")
      const bus = e.app.findRecordById("buses", busId)
      const loc = first("bus_locations", "bus = {:b}", { b: busId })
      if (!loc) return // belum ada posisi, lewati

      const umur = rute.umurMenit(loc.get("updated"))
      if (umur !== null && umur > MAKS_UMUR_LOKASI_MENIT) return

      const lat = loc.getFloat("latitude")
      const lng = loc.getFloat("longitude")
      if (!haltePerRute[routeId]) haltePerRute[routeId] = rute.halteRute(e.app, routeId)
      const stopsRute = haltePerRute[routeId]
      const indeksTujuan = stopsRute.findIndex((s) => s.id === stopId)

      let distKm = haversine(lat, lng, stopLat, stopLng)
      if (indeksTujuan >= 0 && stopsRute.length >= 2) {
        const sepanjang = rute.jarakSepanjangRute(stopsRute, lat, lng, loc.getInt("arah"), indeksTujuan)
        if (sepanjang === null) return
        distKm = sepanjang
      }
      let speed = loc.getFloat("speed")
      if (!speed || speed < 10) speed = 25
      const etaMinutes = Math.max(0, Math.ceil((distKm / speed) * 60))

      const occ = first("occupancy", "bus = {:b}", { b: busId })

      arrivals.push({
        bus_id: busId,
        plate: bus.getString("plate"),
        route: {
          id: routeId,
          code: route.getString("code"),
          name: route.getString("name"),
          color: route.getString("color"),
        },
        distance_km: Math.round(distKm * 100) / 100,
        eta_minutes: etaMinutes,
        occupancy: {
          current: occ ? occ.getInt("current") : 0,
          capacity: bus.getInt("capacity"),
          percentage: occ ? occ.getFloat("percentage") : 0,
          category: occ ? occ.getString("category") : "lengang",
          updated: occ ? String(occ.get("updated")) : null,
        },
      })
    })
  })

  arrivals.sort((a, b) => a.eta_minutes - b.eta_minutes)

  return e.json(200, {
    stop: { id: stopId, name: stop.getString("name") },
    arrivals: arrivals,
  })
})

// GET /api/bisin/analytics  (khusus operator)
routerAdd("GET", "/api/bisin/analytics", (e) => {
  if (e.auth.getString("role") !== "operator") {
    throw new ForbiddenError("Hanya operator yang boleh melihat analitik")
  }

  const perHalteRows = arrayOf(new DynamicModel({
    stop_id: "", nama: "", jenis: "", total: 0,
  }))
  $app.db().newQuery(
    "SELECT e.stop AS stop_id, COALESCE(s.name, '') AS nama, e.jenis AS jenis, COUNT(*) AS total " +
    "FROM passenger_events e LEFT JOIN stops s ON s.id = e.stop " +
    "GROUP BY e.stop, e.jenis"
  ).all(perHalteRows)

  const perJamRows = arrayOf(new DynamicModel({
    jam: "", jenis: "", total: 0,
  }))
  $app.db().newQuery(
    "SELECT strftime('%H', e.waktu, '+7 hours') AS jam, e.jenis AS jenis, COUNT(*) AS total " +
    "FROM passenger_events e GROUP BY jam, e.jenis"
  ).all(perJamRows)

  const perRuteRows = arrayOf(new DynamicModel({
    route_id: "", stop_id: "", jenis: "", total: 0,
  }))
  $app.db().newQuery(
    "SELECT t.route AS route_id, e.stop AS stop_id, e.jenis AS jenis, COUNT(*) AS total " +
    "FROM passenger_events e JOIN trips t ON t.id = e.trip " +
    "GROUP BY t.route, e.stop, e.jenis"
  ).all(perRuteRows)

  const halte = {}
  perHalteRows.forEach((r) => {
    if (!halte[r.stop_id]) halte[r.stop_id] = { stop_id: r.stop_id, nama: r.nama, naik: 0, turun: 0 }
    if (r.jenis === "board") halte[r.stop_id].naik = r.total
    else halte[r.stop_id].turun = r.total
  })

  const jam = {}
  perJamRows.forEach((r) => {
    if (!jam[r.jam]) jam[r.jam] = { jam: r.jam + ":00", naik: 0, turun: 0 }
    if (r.jenis === "board") jam[r.jam].naik = r.total
    else jam[r.jam].turun = r.total
  })

  const namaHalte = {}
  Object.values(halte).forEach((h) => {
    namaHalte[h.stop_id] = h.nama
  })

  const rute = {}
  perRuteRows.forEach((r) => {
    if (!rute[r.route_id]) {
      let kode = ""
      let nama = ""
      try {
        const rec = $app.findRecordById("routes", r.route_id)
        kode = rec.getString("code")
        nama = rec.getString("name")
      } catch (_) {}
      rute[r.route_id] = { route_id: kode || r.route_id, nama: nama, naik: 0, turun: 0, halte: {} }
    }
    const item = rute[r.route_id]
    if (!item.halte[r.stop_id]) item.halte[r.stop_id] = 0
    item.halte[r.stop_id] += r.total
    if (r.jenis === "board") item.naik += r.total
    else item.turun += r.total
  })

  const perRute = Object.values(rute)
    .map((item) => {
      let tersibuk = null
      let maks = -1
      Object.keys(item.halte).forEach((id) => {
        if (item.halte[id] > maks) {
          maks = item.halte[id]
          tersibuk = namaHalte[id] || id
        }
      })
      return { route_id: item.route_id, nama: item.nama, naik: item.naik, turun: item.turun, halte_tersibuk: tersibuk }
    })
    .sort((a, b) => b.naik - a.naik)

  return e.json(200, {
    per_halte: Object.values(halte).sort((a, b) => b.naik - a.naik),
    per_rute: perRute,
    per_jam: Object.values(jam).sort((a, b) => (a.jam < b.jam ? -1 : 1)),
  })
}, $apis.requireAuth("users"))