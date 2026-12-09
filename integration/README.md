# Bis.In Integrasi

Layanan integrasi Bis.In dengan API kelompok lain. Di-deploy di Cloudflare Workers (di luar STB), sehingga API key kelompok lain tersimpan di server ini dan tidak ikut di dalam APK.

## Endpoint

| Method | Endpoint | Fungsi | Sumber data |
|---|---|---|---|
| GET | `/health` | Status layanan dan mitra yang sudah terkonfigurasi | - |
| GET | `/eta-halte?stop_id=` | Bus yang menuju halte, dengan ETA berbasis rute jalan | Bis.In `arrivals` + `bus_locations` + OnTime `POST /predict` |
| GET | `/atraksi?lat=&lng=&radius=&category=` | Daftar atraksi di sekitar pengguna, masing-masing dengan halte Bis.In terdekat | DELIGHT TRAVEL `GET /places/nearby` + Bis.In `stops` |
| GET | `/kondisi-sekitar?lat=&lng=` | Cuaca, saran, dan waktu terbaik bepergian di lokasi pengguna, beserta halte Bis.In terdekat | DELIGHT TRAVEL `GET /context` + Bis.In `stops` |

`/atraksi` mengembalikan daftar `atraksi` (nama, kategori, koordinat, jarak dari pengguna, dan `halte_terdekat`), diurutkan dari yang paling dekat. Aplikasi lalu memanggil `/eta-halte` untuk halte tersebut. `radius` (meter) dan `category` (`budaya`, `alam`, `kuliner`, `hiburan`, `belanja`) bersifat opsional.

`/kondisi-sekitar` mengembalikan `lokasi`, `cuaca` (kondisi, ikon, suhu, sedang hujan, peluang hujan jam berikutnya), `saran` (level dan pesan), `waktu_terbaik` dalam 6 jam ke depan, dan `halte_terdekat` (nama dan jarak dalam meter). Halte terdekat tetap dikirim walaupun DELIGHT TRAVEL tidak menjawab.

Di `/eta-halte`, untuk setiap bus layanan ini mengirim posisi bus dan koordinat halte ke OnTime (`vehicle: car`), lalu mengambil durasi perjalanan dari slot keberangkatan terdekat. Durasi dikalikan 1,2 karena bus lebih lambat dari mobil dan berhenti di halte.

Setiap bus di `/eta-halte` berisi `eta_menit` (ETA yang ditampilkan), `sumber_eta` (`ontime` atau `garis_lurus`), `eta_garis_lurus_menit`, `eta_jalan_menit`, plat, rute, dan okupansi. `sumber.ontime` bernilai `ok`, `cache`, `sebagian`, atau `unavailable`.

## Ketahanan

- Timeout 6 detik untuk setiap panggilan ke mitra.
- Daftar atraksi dari DELIGHT TRAVEL diberi batas tunggu 15 detik, dipakai ulang 1 jam, dan disimpan 6 jam sebagai cadangan, karena endpoint tersebut dapat lambat.
- Data cuaca DELIGHT TRAVEL dipakai ulang 10 menit untuk area yang sama (pembulatan sekitar 1 km) dan disimpan 30 menit sebagai cadangan, karena cuaca tidak berubah setiap detik.
- Respons mitra yang berhasil disimpan 5 menit dan dipakai ulang selama 60 detik untuk posisi bus yang sama, supaya tidak melewati batas 12 permintaan per detik OnTime. Jika mitra gagal, data terakhir dikirim dengan `sumber.<mitra> = "cache"`.
- Jika tidak ada cache, respons tetap 200 dengan `sumber.<mitra> = "unavailable"` dan `pesan` yang bisa ditampilkan aplikasi. Data Bis.In tetap dikirim.
- Galat input: `400`. Halte tidak ditemukan: `404`. Bis.In tidak bisa dihubungi: `502`. Bentuk galat: `{"error": "..."}`.
- Setiap panggilan ke mitra dicatat (mitra, URL, status, durasi) dan bisa dilihat dengan `npm run logs`.

## Menjalankan

`BISIN_KEY` adalah key kelompok `bisin-integrasi` dari collection `api_keys` di Bis.In, dipakai untuk memanggil `/api/bisin/arrivals` yang tidak lagi publik.

```
npm install
npx wrangler login
npx wrangler secret put BISIN_KEY
npx wrangler secret put ONTIME_KEY
npm run deploy
```

`ONTIME_BASE` sudah diisi `https://duotrio.stei.fun/api` dan `DELIGHT_BASE` diisi `https://sabeb.stei.fun/api`. Endpoint `/context` DELIGHT TRAVEL publik, jadi `DELIGHT_KEY` hanya perlu diisi jika mereka memintanya. Untuk mencoba di laptop, salin `.dev.vars.example` menjadi `.dev.vars`, isi key-nya, lalu `npm run dev`.