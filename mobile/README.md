# bis.in — Bandung Bus Information

Aplikasi mobile informasi bus kota Bandung. Penumpang dapat melihat rute, posisi bus simulasi, estimasi kedatangan, dan tingkat keterisian. Operator dapat melihat ringkasan arus penumpang dan menjalankan simulator naik/turun.

> **Catatan data:** posisi bus dan data penumpang pada proyek ini merupakan data simulasi, bukan data operasional langsung.

## Teknologi

- Expo SDK 58, React Native 0.88, TypeScript
- Expo Router (file-based navigation)
- Map view berbasis WebView pada `src/components/map`
- PocketBase API melalui satu service: `src/services/ApiService.js`
- Jest untuk unit test

## Menjalankan aplikasi

```bash
npm ci
npx expo start
```

Buka menggunakan Expo Go yang kompatibel dengan SDK proyek. Untuk membersihkan cache Metro:

```bash
npx expo start -c
```

## Struktur penting

```text
src/
  app/                 Screen dan routing Expo Router
  components/          Komponen UI, navigasi, dan peta
  constants/theme.ts   Design tokens dan palet bis.in
  context/             Auth dan pilihan bahasa
  i18n/                Teks Indonesia / Inggris
  services/            API service, data contoh, dan mock server
  utils/               Validasi form
assets/images/         Ikon, splash, dan aset visual
```

## Aturan integrasi API

- Semua request jaringan dari screen harus melalui `src/services/ApiService.js`.
- Jangan menaruh API key perangkat atau mitra di aplikasi mobile.
- Saklar `USE_MOCK_*` dipertahankan untuk pengujian offline. Periksa konfigurasi di `ApiService.js` sebelum demo agar sumber data yang aktif sesuai skenario.
- Jangan mengubah kontrak endpoint atau bentuk data tanpa mencocokkannya dengan backend.

## Pemeriksaan sebelum demo

```bash
npm test -- --runInBand
npx expo lint
npx expo start -c
```

Uji minimal: login penumpang/operator, navigasi tab sesuai peran, daftar rute, peta dan posisi bus, pemilihan halte/ETA, filter peta tematik, pergantian bahasa, analitik operator, simulator naik/turun, laporan, dan logout.
