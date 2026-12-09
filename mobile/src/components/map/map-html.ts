// Membuat halaman HTML berisi peta MapLibre GL (tampilan meniru MitraDarat).
// Peta dasar: OpenFreeMap "positron" (abu-abu bersih; data OpenStreetMap, gratis, tanpa kunci API).
// Mau lebih berwarna? Ganti STYLE_URL ke .../styles/liberty.
// Halaman ini dijalankan di dalam WebView (HP) atau iframe (web).
//
// Tampilan bus (seperti MitraDarat):
// - zoom jauh  : panah sewarna rute, menunjuk arah jalan bus
// - zoom dekat : simbol bus + pil okupansi "28/40" berwarna status
//
// Komunikasi dua arah:
// - Aplikasi -> peta : perintah MapCommand (HP: window.__cmd(...), web: postMessage)
// - Peta -> aplikasi : pesan JSON { type: 'stop', id } saat halte diketuk.

export type Stop = { id: string; name: string; lat: number; lng: number };
export type RouteGeometry = { stops: Stop[]; path: [number, number][] };
export type MapRoute = RouteGeometry & { route_id: string; color: string };

// Status kepadatan dari backend: low <40%, light 40–<70%, medium 70–<100%, high >=100%.
export type BusStatus = 'low' | 'light' | 'medium' | 'high';
export type BusPosition = {
  bus_id: string;
  route_id: string;
  lat: number;
  lng: number;
  plate?: string;
  heading: number | null; // derajat dari utara; null = hitung dari arah jalur rute
  status: BusStatus;
  passengers: number;
  capacity: number;
};
export type LatLng = { lat: number; lng: number };
// Tempat untuk peta tematik (atraksi, SPBU, minimarket, dst.).
export type Place = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  category: string;
  distance_m?: number;
};

export type MapCommand =
  | { type: 'buses'; buses: BusPosition[] }
  | { type: 'select'; routeId: string | null } // null = tampilkan semua rute
  | { type: 'me'; position: LatLng; center: boolean } // lokasi pengguna
  | { type: 'places'; places: Place[] }; // titik peta tematik (kosong = hapus)
export type MapMessage = { type: 'stop' | 'place'; id: string };

export const STATUS_COLOR: Record<BusStatus, string> = {
  low: '#1E8E3E', // hijau
  light: '#6A9F1E', // hijau kekuningan
  medium: '#E8A200', // kuning
  high: '#D93025', // merah
};

// Mulai zoom berapa panah berubah jadi simbol bus.
export const BUS_ICON_ZOOM = 14.5;

export type MapOptions = {
  topInset: number; // ruang di atas yang tertutup bilah atas + status bar
  bottomInset: number; // ruang di bawah yang tertutup tab bar
};

// Props komponen <LeafletMap> (sama untuk versi HP dan web).
export type LeafletMapProps = MapOptions & {
  routes: MapRoute[];
  selectedRouteId: string | null; // null = semua rute
  buses: BusPosition[];
  myLocation: LatLng | null;
  centerKey: number; // naik 1 setiap tombol lokasi ditekan -> peta dipusatkan ke lokasi
  onStopPress: (stopId: string) => void;
  places: Place[];
  onPlacePress: (placeId: string) => void;
};

// JSON aman untuk disisipkan ke dalam <script> (mencegah "</script>" memutus kode).
function safeJson(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

const MAPLIBRE = 'https://unpkg.com/maplibre-gl@4.7.1/dist';
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

export function buildMapHtml(routes: MapRoute[], options: MapOptions) {
  const top = Math.round(options.topInset);
  const bottom = Math.round(options.bottomInset);
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
<link rel="stylesheet" href="${MAPLIBRE}/maplibre-gl.css" />
<style>
  html, body, #map { margin: 0; height: 100%; width: 100%; background: #f2efe9; }
  body { font-family: -apple-system, Roboto, sans-serif; }
  /* Atribusi di atas tab bar supaya tetap terbaca. */
  .maplibregl-ctrl-bottom-right, .maplibregl-ctrl-bottom-left { bottom: ${bottom}px; }
  .maplibregl-ctrl-attrib { font-size: 10px; background: rgba(255,255,255,.75); }
  .note { position: absolute; z-index: 10; left: 12px; right: 12px; bottom: ${bottom + 28}px;
    padding: 8px 10px; border-radius: 10px; background: #FDECEA; color: #B3261E;
    font-size: 13px; text-align: center; display: none; }
  /* Simbol bus saat zoom dekat. */
  .bus { display: flex; align-items: center; cursor: default; }
  .bus .ic { width: 28px; height: 28px; border-radius: 50%; border: 3px solid #fff; background: #24272B !important;
    display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 4px rgba(0,0,0,.35); }
  .bus .occ { margin-left: -4px; padding: 2px 7px 2px 9px; border-radius: 0 10px 10px 0;
    color: #fff; font: 700 11px/15px -apple-system, Roboto, sans-serif; border: 2px solid #fff;
    border-left: 0; box-shadow: 0 1px 4px rgba(0,0,0,.25); }
  .hide-bus .bus { display: none; }
  .me { width: 16px; height: 16px; border-radius: 50%; background: #1A73E8; border: 3px solid #fff;
    box-shadow: 0 0 0 10px rgba(26,115,232,.18), 0 1px 3px rgba(0,0,0,.3); }
</style>
</head>
<body>
<div id="map"></div>
<div id="note" class="note"></div>
<script src="${MAPLIBRE}/maplibre-gl.js"></script>
<script>
(function () {
  var ROUTES = ${safeJson(routes)};
  var STATUS = ${safeJson(STATUS_COLOR)};
  var BUS_ZOOM = ${BUS_ICON_ZOOM};
  var PADDING = { top: ${top + 20}, bottom: ${bottom + 28}, left: 28, right: 28 };
  var NONE = '__none__';
  var note = document.getElementById('note');
  var noteShown = false;
  function showNote(text) { if (noteShown) return; noteShown = true; note.textContent = text; note.style.display = 'block'; }

  // Kirim pesan ke aplikasi (WebView di HP, atau halaman induk di web).
  function send(msg) {
    var text = JSON.stringify(msg);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
    else if (window.parent !== window) window.parent.postMessage(text, '*');
  }

  // Keadaan terakhir dari aplikasi (disimpan dulu kalau peta belum siap).
  var state = { selected: null, buses: [], me: null, places: [] };
  window.__cmd = function (msg) {
    try {
      if (!msg) return;
      if (msg.type === 'buses') { state.buses = msg.buses || []; if (ready) drawBuses(); }
      else if (msg.type === 'select') { state.selected = msg.routeId; if (ready) applySelect(true); }
      else if (msg.type === 'places') { state.places = msg.places || []; if (ready) drawPlaces(); }
      else if (msg.type === 'me') { state.me = msg.position; if (ready) drawMe(msg.center); }
    } catch (e) {}
  };
  // Versi web: perintah datang lewat postMessage dari halaman induk.
  window.addEventListener('message', function (e) {
    try { window.__cmd(typeof e.data === 'string' ? JSON.parse(e.data) : e.data); } catch (err) {}
  });

  // Kalau MapLibre gagal diunduh (mis. offline), tampilkan pesan, jangan crash.
  if (typeof maplibregl === 'undefined') { showNote('Peta gagal dimuat. Periksa koneksi internet.'); return; }

  var routeColor = {};
  var routeBounds = {};
  var allBounds = null;
  ROUTES.forEach(function (r) {
    routeColor[r.route_id] = r.color;
    var b = new maplibregl.LngLatBounds();
    r.path.forEach(function (p) { b.extend([p[1], p[0]]); });
    routeBounds[r.route_id] = b;
    if (!allBounds) allBounds = new maplibregl.LngLatBounds(b.getSouthWest(), b.getNorthEast());
    else allBounds.extend(b);
  });

  var map;
  try {
    var opts = {
      container: 'map',
      style: '${STYLE_URL}',
      attributionControl: { compact: false },
      dragRotate: false,
      pitchWithRotate: false
    };
    // Jangan isi center/zoom dengan undefined: MapLibre menganggapnya nilai (NaN).
    if (allBounds) { opts.bounds = allBounds; opts.fitBoundsOptions = { padding: PADDING }; }
    else { opts.center = [107.6191, -6.9175]; opts.zoom = 13; }
    map = new maplibregl.Map(opts);
    map.touchZoomRotate.disableRotation();
  } catch (e) {
    showNote('Peta tidak bisa ditampilkan di perangkat ini.');
    return;
  }

  // Gambar/tile gagal dimuat: beri tahu sekali saja, aplikasi tidak crash.
  map.on('error', function () { showNote('Sebagian gambar peta gagal dimuat.'); });

  // Gambar panah (menghadap ke atas/utara), warnanya diatur lewat icon-color.
  function arrowImage() {
    var s = 48, c = document.createElement('canvas');
    c.width = s; c.height = s;
    var g = c.getContext('2d');
    g.beginPath();
    g.moveTo(24, 4); g.lineTo(42, 42); g.lineTo(24, 32); g.lineTo(6, 42); g.closePath();
    g.fillStyle = '#000'; g.fill();
    return g.getImageData(0, 0, s, s);
  }

  var BUS_SVG = '<svg width="15" height="15" viewBox="0 0 24 24"><path fill="#F3C64E" fill-rule="evenodd" d="M6 2h12a3 3 0 0 1 3 3v12a2 2 0 0 1-1 1.7V21h-3v-2H7v2H4v-2.3A2 2 0 0 1 3 17V5a3 3 0 0 1 3-3zM5 6v5h14V6H5zm2 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm10 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/></svg>';

  var ready = false;
  map.on('load', function () {
    map.addImage('bus-arrow', arrowImage(), { sdf: true, pixelRatio: 2 });

    // Garis rute.
    map.addSource('routes', { type: 'geojson', data: { type: 'FeatureCollection', features: ROUTES.map(function (r) {
      return { type: 'Feature', properties: { route_id: r.route_id, color: r.color },
        geometry: { type: 'LineString', coordinates: r.path.map(function (p) { return [p[1], p[0]]; }) } };
    }) } });
    map.addLayer({ id: 'route-line', type: 'line', source: 'routes',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 16, 6], 'line-opacity': 0.95 } });

    // Halte: semua halte tampil saat zoom dekat; halte rute terpilih tampil di semua zoom.
    var stopFeatures = [];
    ROUTES.forEach(function (r) {
      r.stops.forEach(function (s) {
        stopFeatures.push({ type: 'Feature', properties: { id: s.id, name: s.name, route_id: r.route_id, color: r.color },
          geometry: { type: 'Point', coordinates: [s.lng, s.lat] } });
      });
    });
    // Ikon halte berbentuk papan halte/bus-stop, bukan lingkaran generik.
    var stopCanvas = document.createElement('canvas');
    stopCanvas.width = 64; stopCanvas.height = 64;
    var sg = stopCanvas.getContext('2d');
    // roundRect belum ada di WebView lama: buat sendiri dengan arcTo.
    function rr(x, y, w, h, r) {
      sg.beginPath();
      if (sg.roundRect) { sg.roundRect(x, y, w, h, r); return; }
      sg.moveTo(x + r, y); sg.arcTo(x + w, y, x + w, y + h, r); sg.arcTo(x + w, y + h, x, y + h, r);
      sg.arcTo(x, y + h, x, y, r); sg.arcTo(x, y, x + w, y, r); sg.closePath();
    }
    sg.fillStyle = '#24272B'; rr(5, 5, 54, 54, 17); sg.fill();
    sg.strokeStyle = '#FFFFFF'; sg.lineWidth = 3; sg.stroke();
    sg.fillStyle = '#E5A817'; rr(11, 11, 42, 42, 12); sg.fill();
    sg.strokeStyle = '#24272B'; sg.lineWidth = 3.5; sg.lineCap = 'round'; sg.lineJoin = 'round';
    sg.beginPath(); sg.moveTo(22, 43); sg.lineTo(22, 22); sg.lineTo(42, 22); sg.lineTo(42, 43); sg.stroke();
    sg.beginPath(); sg.moveTo(18, 43); sg.lineTo(46, 43); sg.moveTo(18, 18); sg.lineTo(46, 18); sg.stroke();
    sg.fillStyle = '#24272B'; sg.beginPath(); sg.arc(27, 31, 2, 0, Math.PI * 2); sg.arc(37, 31, 2, 0, Math.PI * 2); sg.fill();
    map.addImage('stop-marker', sg.getImageData(0, 0, 64, 64), { pixelRatio: 2 });

    map.addSource('stops', { type: 'geojson', data: { type: 'FeatureCollection', features: stopFeatures } });
    var labelLayout = { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 12,
      'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-optional': true };
    var labelPaint = { 'text-color': '#202124', 'text-halo-color': '#fff', 'text-halo-width': 1.5 };
    map.addLayer({ id: 'stop-all', type: 'symbol', source: 'stops', minzoom: 13,
      layout: { 'icon-image': 'stop-marker', 'icon-size': ['interpolate', ['linear'], ['zoom'], 13, 0.28, 16, 0.42],
        'icon-allow-overlap': false, 'icon-ignore-placement': false } });
    map.addLayer({ id: 'stop-all-label', type: 'symbol', source: 'stops', minzoom: 14.5,
      layout: labelLayout, paint: labelPaint });
    map.addLayer({ id: 'stop-marker-selected', type: 'symbol', source: 'stops',
      layout: { 'icon-image': 'stop-marker', 'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.34, 16, 0.48],
        'icon-allow-overlap': true, 'icon-ignore-placement': true } });
    map.addLayer({ id: 'stop-label', type: 'symbol', source: 'stops', minzoom: 13.5,
      layout: labelLayout, paint: labelPaint });
    ['stop-all', 'stop-marker-selected'].forEach(function (layer) {
      map.on('click', layer, function (e) {
        var f = e.features && e.features[0];
        if (f) send({ type: 'stop', id: f.properties.id });
      });
    });

    // Bus saat zoom jauh: panah sewarna rute, diputar sesuai arah jalan.
    map.addSource('buses', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'bus-arrow', type: 'symbol', source: 'buses', maxzoom: BUS_ZOOM,
      layout: { 'icon-image': 'bus-arrow', 'icon-size': ['interpolate', ['linear'], ['zoom'], 9, 0.45, 11, 0.6, 14, 0.85],
        'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true, 'icon-ignore-placement': true },
      paint: { 'icon-color': ['get', 'color'], 'icon-halo-color': '#ffffff', 'icon-halo-width': 1.5 } });

    // Simbol bus saat zoom dekat (penanda HTML), disembunyikan saat zoom jauh.
    map.on('zoom', updateBusVisibility);
    updateBusVisibility();

    // Titik peta tematik: lingkaran gelap berbingkai mustard + nama saat zoom dekat.
    map.addSource('places', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'place-dot', type: 'circle', source: 'places',
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 5, 16, 9], 'circle-color': '#282C31',
        'circle-stroke-color': '#CCA946', 'circle-stroke-width': 2.5 } });
    map.addLayer({ id: 'place-label', type: 'symbol', source: 'places', minzoom: 14,
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 12,
        'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-optional': true },
      paint: { 'text-color': '#202124', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
    map.on('click', 'place-dot', function (e) {
      var f = e.features && e.features[0];
      if (f) send({ type: 'place', id: f.properties.id });
    });

    ready = true;
    applySelect(false);
    drawBuses();
    drawPlaces();
    if (state.me) drawMe(false);
  });

  function applySelect(animate) {
    var id = state.selected;
    map.setFilter('route-line', id ? ['==', ['get', 'route_id'], id] : null);
    map.setFilter('stop-marker-selected', ['==', ['get', 'route_id'], id || NONE]);
    map.setFilter('stop-label', ['==', ['get', 'route_id'], id || NONE]);
    map.setFilter('stop-all', id ? ['!=', ['get', 'route_id'], id] : null);
    map.setFilter('stop-all-label', id ? ['!=', ['get', 'route_id'], id] : null);
    var b = id && routeBounds[id] ? routeBounds[id] : allBounds;
    if (b && (animate || id)) map.fitBounds(b, { padding: PADDING, duration: animate ? 600 : 0 });
  }

  function updateBusVisibility() {
    document.body.classList.toggle('hide-bus', map.getZoom() < BUS_ZOOM);
  }

  // Menempatkan bus di jalan.
  // Simulasi server menggerakkan bus LURUS dari halte ke halte, jadi posisinya bisa ratusan meter
  // dari jalan. Caranya: cari bus ada di antara halte ke-k dan ke-(k+1) dan sudah berapa persen
  // (t), lalu taruh di titik yang sama persennya di sepanjang JALAN antara kedua halte itu.
  var LAT0 = -6.9, KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KY = 110540;
  function xy(lat, lng) { return [lng * KX, lat * KY]; }
  // Titik terdekat pada ruas a-b: { d jarak, t 0..1 }
  function project(p, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
    var t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
    return { d: Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)), t: t };
  }
  function bearing(a, b) { return (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI + 360) % 360; }

  var ROUTE_GEO = {};
  ROUTES.forEach(function (r) {
    var pts = r.path.map(function (p) { return xy(p[0], p[1]); });
    if (pts.length < 2) return;
    var cum = [0];
    for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    // Posisi tiap halte di sepanjang jalan (selalu maju, mengikuti urutan halte).
    var stopsXY = r.stops.map(function (s) { return xy(s.lat, s.lng); });
    var stopProg = [], from = 0;
    stopsXY.forEach(function (sp) {
      var best = null;
      for (var i = from; i < pts.length - 1; i++) {
        var q = project(sp, pts[i], pts[i + 1]);
        if (!best || q.d < best.d) best = { d: q.d, i: i, t: q.t };
      }
      if (!best) best = { i: pts.length - 2, t: 1 };
      from = best.i;
      stopProg.push(cum[best.i] + best.t * (cum[best.i + 1] - cum[best.i]));
    });
    ROUTE_GEO[r.route_id] = { pts: pts, cum: cum, stopsXY: stopsXY, stopProg: stopProg };
  });

  // Titik di jalan pada jarak 'prog' meter dari awal rute + arah ruasnya.
  function pointAt(G, prog) {
    var i = 0;
    while (i < G.cum.length - 2 && G.cum[i + 1] < prog) i++;
    var seg = G.cum[i + 1] - G.cum[i];
    var t = seg ? Math.max(0, Math.min(1, (prog - G.cum[i]) / seg)) : 0;
    var a = G.pts[i], b = G.pts[i + 1];
    return { x: a[0] + t * (b[0] - a[0]), y: a[1] + t * (b[1] - a[1]), heading: bearing(a, b) };
  }

  var lastProgress = {};
  function snapBus(b) {
    var G = ROUTE_GEO[b.route_id];
    if (!G) return { lat: b.lat, lng: b.lng, heading: b.heading || 0 };
    var p = xy(b.lat, b.lng), prog, chordHeading = null;

    // 1. Bus sudah di jalan (<40 m)? Pakai titik jalan terdekat.
    var road = null;
    for (var i = 0; i < G.pts.length - 1; i++) {
      var q = project(p, G.pts[i], G.pts[i + 1]);
      if (!road || q.d < road.d) road = { d: q.d, i: i, t: q.t };
    }
    if (road.d < 40 || G.stopsXY.length < 2) {
      prog = G.cum[road.i] + road.t * (G.cum[road.i + 1] - G.cum[road.i]);
    } else {
      // 2. Bus di garis lurus antar halte: petakan ke jalan dengan persen yang sama.
      var best = null;
      for (var k = 0; k < G.stopsXY.length - 1; k++) {
        var c = project(p, G.stopsXY[k], G.stopsXY[k + 1]);
        if (!best || c.d < best.d) best = { d: c.d, k: k, t: c.t };
      }
      prog = G.stopProg[best.k] + best.t * (G.stopProg[best.k + 1] - G.stopProg[best.k]);
      chordHeading = bearing(G.stopsXY[best.k], G.stopsXY[best.k + 1]);
    }

    var at = pointAt(G, prog);
    var heading = at.heading;
    // Arah: bandingkan dengan posisi sebelumnya; kalau belum ada, pakai arah dari server.
    var prev = lastProgress[b.bus_id];
    var moved = prev !== undefined && Math.abs(prog - prev) > 2;
    if (moved) {
      if (prog < prev) heading = (heading + 180) % 360;
    } else if (typeof b.heading === 'number') {
      var ref = chordHeading !== null ? chordHeading : at.heading;
      if (Math.abs(((b.heading - ref + 540) % 360) - 180) > 90) heading = (heading + 180) % 360;
    }
    if (prev === undefined || moved) lastProgress[b.bus_id] = prog;
    return { lat: at.y / KY, lng: at.x / KX, heading: heading };
  }

  var busMarkers = {};
  function busHtml(b) {
    var rc = routeColor[b.route_id] || '#555';
    var sc = STATUS[b.status] || '#555';
    return '<div class="ic" style="border-color:' + rc + '">' + BUS_SVG + '</div>' +
      '<div class="occ" style="background:' + sc + '">' + b.passengers + '/' + b.capacity + '</div>';
  }
  function drawBuses() {
    var buses = state.buses.map(function (b) {
      var p = snapBus(b);
      return Object.assign({}, b, { lat: p.lat, lng: p.lng, heading: p.heading });
    });
    map.getSource('buses').setData({ type: 'FeatureCollection', features: buses.map(function (b) {
      return { type: 'Feature', properties: { heading: b.heading || 0, color: routeColor[b.route_id] || '#555' },
        geometry: { type: 'Point', coordinates: [b.lng, b.lat] } };
    }) });
    var seen = {};
    buses.forEach(function (b) {
      seen[b.bus_id] = true;
      var m = busMarkers[b.bus_id];
      if (!m) {
        var el = document.createElement('div');
        el.className = 'bus';
        m = busMarkers[b.bus_id] = new maplibregl.Marker({ element: el, anchor: 'left', offset: [-15, 0] })
          .setLngLat([b.lng, b.lat]).addTo(map);
      }
      m.setLngLat([b.lng, b.lat]);
      m.getElement().innerHTML = busHtml(b);
      m.getElement().title = (b.plate || b.bus_id) + ' · ' + b.passengers + '/' + b.capacity + ' · ' + b.status;
    });
    Object.keys(busMarkers).forEach(function (id) {
      if (!seen[id]) { busMarkers[id].remove(); delete busMarkers[id]; }
    });
  }

  function drawPlaces() {
    map.getSource('places').setData({ type: 'FeatureCollection', features: state.places.map(function (p) {
      return { type: 'Feature', properties: { id: p.id, name: p.name },
        geometry: { type: 'Point', coordinates: [p.lng, p.lat] } };
    }) });
    if (state.places.length > 1) {
      var pb = new maplibregl.LngLatBounds();
      state.places.forEach(function (p) { pb.extend([p.lng, p.lat]); });
      map.fitBounds(pb, { padding: PADDING, duration: 500, maxZoom: 15.5 });
    }
  }

  // Titik biru lokasi pengguna.
  var meMarker = null;
  function drawMe(center) {
    var ll = [state.me.lng, state.me.lat];
    if (!meMarker) {
      var el = document.createElement('div');
      el.className = 'me';
      meMarker = new maplibregl.Marker({ element: el }).setLngLat(ll).addTo(map);
    } else meMarker.setLngLat(ll);
    if (center) map.easeTo({ center: ll, zoom: Math.max(map.getZoom(), 15), padding: PADDING, duration: 600 });
  }
})();
</script>
</body>
</html>`;
}

// Membaca pesan dari peta dengan aman (abaikan pesan yang bukan milik kita).
export function parseMapMessage(raw: unknown): MapMessage | null {
  try {
    const msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (msg && (msg.type === 'stop' || msg.type === 'place') && typeof msg.id === 'string') return msg;
  } catch {
    // bukan JSON
  }
  return null;
}
