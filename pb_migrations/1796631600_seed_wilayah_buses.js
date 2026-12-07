/// Melengkapi data: 4 wilayah x 2 bus = 8 bus.
///  - Rute baru D "Leuwipanjang – Soreang" (wilayah selatan, ungu) beserta 4 haltenya.
///  - Bus tambahan: D 7102 CD (rute B), D 7202 EF (rute C), D 7301 GH dan D 7302 GH (rute D).
///  - Setiap bus baru diberi trip "ongoing", posisi awal di salah satu halte rutenya, dan okupansi 0.
/// Aman dijalankan ulang: data yang sudah ada (berdasarkan kode rute, nama halte, plat) tidak dibuat dua kali.
/// Koordinat halte rute D diambil dari sumber publik dan bersifat perkiraan.
migrate((app) => {
  const first = (col, filter, params) => {
    try {
      return app.findFirstRecordByFilter(col, filter, params || {})
    } catch (_) {
      return null
    }
  }

  const buat = (col, data) => {
    const rec = new Record(app.findCollectionByNameOrId(col))
    for (const k in data) rec.set(k, data[k])
    app.save(rec)
    return rec
  }

  // 1. Rute D (Bandung Selatan)
  let ruteD = first("routes", "code = 'D'")
  if (!ruteD) {
    ruteD = buat("routes", {
      code: "D",
      name: "Leuwipanjang – Soreang",
      color: "#8E24AA",
      wilayah: "selatan",
    })
  }

  // 2. Halte rute D, berurutan dari Leuwipanjang ke Soreang
  const halteD = [
    { name: "Terminal Leuwipanjang", latitude: -6.945366, longitude: 107.593809 },
    { name: "Festival Citylink", latitude: -6.929761, longitude: 107.586401 },
    { name: "Soreang", latitude: -7.025253, longitude: 107.51976 },
    { name: "Alun-alun Soreang", latitude: -7.03722, longitude: 107.51667 },
  ]
  const stopIds = []
  halteD.forEach((h, i) => {
    let stop = first("stops", "name = {:n}", { n: h.name })
    if (!stop) stop = buat("stops", h)
    stopIds.push(stop.id)

    const link = first("route_stops", "route = {:r} && stop = {:s}", { r: ruteD.id, s: stop.id })
    if (!link) buat("route_stops", { route: ruteD.id, stop: stop.id, sequence: i + 1 })
  })

  // Posisi awal bus: koordinat halte ke-n pada sebuah rute
  const posisiHalte = (routeId, sequence) => {
    const link = first("route_stops", "route = {:r} && sequence = {:q}", { r: routeId, q: sequence })
      || first("route_stops", "route = {:r}", { r: routeId })
    if (!link) return null
    const stop = app.findRecordById("stops", link.getString("stop"))
    return { latitude: stop.getFloat("latitude"), longitude: stop.getFloat("longitude") }
  }

  // 3. Bus baru
  const busBaru = [
    { plate: "D 7102 CD", routeCode: "B", sequence: 2 },
    { plate: "D 7202 EF", routeCode: "C", sequence: 2 },
    { plate: "D 7301 GH", routeCode: "D", sequence: 1 },
    { plate: "D 7302 GH", routeCode: "D", sequence: 4 },
  ]

  busBaru.forEach((b) => {
    const rute = first("routes", "code = {:c}", { c: b.routeCode })
    if (!rute) return // rute belum ada di database ini

    let bus = first("buses", "plate = {:p}", { p: b.plate })
    if (!bus) bus = buat("buses", { plate: b.plate, capacity: 30, route: rute.id })

    let trip = first("trips", "bus = {:b} && status = 'ongoing'", { b: bus.id })
    if (!trip) trip = buat("trips", { bus: bus.id, route: rute.id, status: "ongoing" })

    const pos = posisiHalte(rute.id, b.sequence)
    if (pos && !first("bus_locations", "bus = {:b}", { b: bus.id })) {
      buat("bus_locations", { bus: bus.id, latitude: pos.latitude, longitude: pos.longitude, speed: 20 })
    }

    if (!first("occupancy", "bus = {:b}", { b: bus.id })) {
      buat("occupancy", { bus: bus.id, trip: trip.id, current: 0, percentage: 0, category: "lengang" })
    }
  })
}, (app) => {
  // Rollback: hapus data yang dibuat migrasi ini
  const hapusSemua = (col, filter, params) => {
    try {
      app.findRecordsByFilter(col, filter, "", 0, 0, params || {}).forEach((r) => app.delete(r))
    } catch (_) {}
  }

  ;["D 7102 CD", "D 7202 EF", "D 7301 GH", "D 7302 GH"].forEach((plate) => {
    let bus = null
    try {
      bus = app.findFirstRecordByFilter("buses", "plate = {:p}", { p: plate })
    } catch (_) {
      return
    }
    hapusSemua("occupancy", "bus = {:b}", { b: bus.id })
    hapusSemua("bus_locations", "bus = {:b}", { b: bus.id })
    hapusSemua("passenger_events", "bus = {:b}", { b: bus.id })
    hapusSemua("trips", "bus = {:b}", { b: bus.id })
    app.delete(bus)
  })

  let ruteD = null
  try {
    ruteD = app.findFirstRecordByFilter("routes", "code = 'D'")
  } catch (_) {}
  if (ruteD) {
    hapusSemua("route_stops", "route = {:r}", { r: ruteD.id })
    app.delete(ruteD)
  }
  // Halte hanya dihapus kalau tidak dipakai rute lain
  ;["Terminal Leuwipanjang", "Festival Citylink", "Soreang", "Alun-alun Soreang"].forEach((n) => {
    let stop = null
    try {
      stop = app.findFirstRecordByFilter("stops", "name = {:n}", { n: n })
    } catch (_) {
      return
    }
    let dipakai = null
    try {
      dipakai = app.findFirstRecordByFilter("route_stops", "stop = {:s}", { s: stop.id })
    } catch (_) {}
    if (!dipakai) app.delete(stop)
  })
})
