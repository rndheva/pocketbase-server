const RADIUS_BUMI_KM = 6371

function rad(d) {
  return (d * Math.PI) / 180
}

function jarakKm(lat1, lng1, lat2, lng2) {
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const a = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.pow(Math.sin(dLng / 2), 2)
  return 2 * RADIUS_BUMI_KM * Math.asin(Math.sqrt(a))
}

function arahDerajat(lat1, lng1, lat2, lng2) {
  const y = Math.sin(rad(lng2 - lng1)) * Math.cos(rad(lat2))
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lng2 - lng1))
  const deg = (Math.atan2(y, x) * 180) / Math.PI
  return Math.round(((deg % 360) + 360) % 360)
}

function halteRute(app, routeId) {
  const links = app.findRecordsByFilter("route_stops", "route = {:r}", "sequence", 200, 0, { r: routeId })
  const hasil = []
  links.forEach((l) => {
    try {
      const s = app.findRecordById("stops", l.getString("stop"))
      hasil.push({ id: s.id, lat: s.getFloat("latitude"), lng: s.getFloat("longitude") })
    } catch (_) {}
  })
  return hasil
}

function proyeksi(stops, lat, lng) {
  if (!stops || stops.length < 2) return null
  const kx = Math.cos(rad(lat)) * 111.32
  const ky = 110.574
  let terbaik = null
  for (let j = 0; j < stops.length - 1; j++) {
    const ax = stops[j].lng * kx
    const ay = stops[j].lat * ky
    const bx = stops[j + 1].lng * kx
    const by = stops[j + 1].lat * ky
    const px = lng * kx
    const py = lat * ky
    const dx = bx - ax
    const dy = by - ay
    const kuadrat = dx * dx + dy * dy
    let t = kuadrat === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / kuadrat
    t = Math.max(0, Math.min(1, t))
    const cx = ax + t * dx
    const cy = ay + t * dy
    const d = Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy))
    if (!terbaik || d < terbaik.d) terbaik = { j: j, t: t, d: d }
  }
  return terbaik
}

function arahGerak(stops, latLama, lngLama, latBaru, lngBaru) {
  const a = proyeksi(stops, latLama, lngLama)
  const b = proyeksi(stops, latBaru, lngBaru)
  if (!a || !b) return 0
  const selisih = b.j + b.t - (a.j + a.t)
  if (Math.abs(selisih) < 0.02) return 0
  return selisih > 0 ? 1 : -1
}

function jarakSepanjangRute(stops, lat, lng, arah, indeksTujuan) {
  const langsung = jarakKm(lat, lng, stops[indeksTujuan].lat, stops[indeksTujuan].lng)
  if (!arah) return langsung
  const p = proyeksi(stops, lat, lng)
  if (!p) return langsung

  const ruas = (k) => jarakKm(stops[k].lat, stops[k].lng, stops[k + 1].lat, stops[k + 1].lng)
  const j = p.j

  if (arah > 0) {
    if (indeksTujuan >= j + 1) {
      let total = jarakKm(lat, lng, stops[j + 1].lat, stops[j + 1].lng)
      for (let k = j + 1; k < indeksTujuan; k++) total += ruas(k)
      return total
    }
    if (indeksTujuan === j && p.t < 0.05) return jarakKm(lat, lng, stops[j].lat, stops[j].lng)
    return null
  }

  if (indeksTujuan <= j) {
    let total = jarakKm(lat, lng, stops[j].lat, stops[j].lng)
    for (let k = indeksTujuan; k < j; k++) total += ruas(k)
    return total
  }
  if (indeksTujuan === j + 1 && p.t > 0.95) return jarakKm(lat, lng, stops[j + 1].lat, stops[j + 1].lng)
  return null
}

function umurMenit(nilai) {
  const waktu = new Date(String(nilai).replace(" ", "T"))
  if (isNaN(waktu.getTime())) return null
  return (Date.now() - waktu.getTime()) / 60000
}

module.exports = { jarakKm, arahDerajat, halteRute, proyeksi, arahGerak, jarakSepanjangRute, umurMenit }
