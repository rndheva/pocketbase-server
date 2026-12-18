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

## Server yang dipakai

Aplikasi tidak menyimpan API key apa pun; hanya token login pengguna.

| Tujuan | URL |
|---|---|
| Backend inti Bis.In (STB) | `https://bisin.stei.fun/api` |
| Layanan integrasi (OnTime dan DELIGHT TRAVEL) | `https://bisin-integrasi.bisin.workers.dev` |

Dokumentasi backend ada di [`../README.md`](../README.md) dan layanan integrasi di [`../integrasi-worker/README.txt`](../integrasi-worker/README.txt).

## Sumber data peta dan atribusi

- Rute, halte, dan bentuk jalur Koridor 2, 3, dan 4 Metro Jabar Trans: © OpenStreetMap contributors dan Transport for Bandung ([transportforbandung.org](https://transportforbandung.org/peta-interaktif)), lisensi [ODbL](https://opendatacommons.org/licenses/odbl/). Bentuk jalur tersimpan di `src/services/routeRoads.json`.
- Peta dasar: OpenFreeMap, OpenMapTiles, dan OpenStreetMap.
- Posisi bus dan jumlah penumpang adalah data simulasi dari backend, bukan dari perangkat bus sungguhan.

## Akun demo

Akun ini khusus untuk demo dan penilaian. Data bus dan penumpang di dalamnya adalah data simulasi.

| Peran | Email | Password | Akses |
|---|---|---|---|
| Penumpang | `penumpang@gmail.com` | `penumpang123` | Beranda, Peta, Akun |
| Operator | `operator@gmail.com` | `operator123` | Beranda, Peta, Analitik, Simulator, Akun |

Pendaftaran mandiri ditutup, dan pengguna tidak dapat mengubah perannya sendiri.

## Membangun APK (EAS Build)

APK rilis dibangun dengan profil `preview` pada `eas.json` (paket `com.k01.bisin`):

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile preview
```

Setelah selesai, unduh APK dari tautan yang diberikan EAS lalu pasang di HP Android. Sebelum membangun, pastikan saklar `USE_MOCK_LOGIN`, `USE_MOCK_BUSES`, `USE_MOCK_SIMULATOR`, `USE_MOCK_MAP`, `USE_MOCK_ANALYTICS`, dan `USE_MOCK_ATTRACTIONS` di `src/services/ApiService.js` bernilai `false` agar aplikasi memakai server sungguhan. (`USE_MOCK` tanpa akhiran hanya dipakai `getFleet`, yang tidak dipanggil layar mana pun.)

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
