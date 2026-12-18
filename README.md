# Bis.In API

Backend API untuk **Bis.In**, sebuah sistem informasi bus kota Bandung yang dikembangkan sebagai proyek tugas kuliah. Backend ini digunakan untuk mengelola posisi bus, aktivitas penumpang, okupansi, estimasi kedatangan bus (ETA), dan analitik arus penumpang.

Seluruh data yang digunakan dalam proyek ini masih berupa data simulasi dan dibuat khusus untuk kebutuhan pengembangan serta pengujian sistem.

## Tentang Proyek

Bis.In menyediakan beberapa fitur utama melalui API:

- **Live Bus Tracking** – menyediakan informasi posisi bus berdasarkan koordinat GPS.
- **Passenger Events** – mencatat aktivitas penumpang naik dan turun.
- **Real-Time Occupancy** – menghitung jumlah penumpang dan tingkat kepadatan setiap bus.
- **Bus Arrival Estimation** – menampilkan daftar bus yang diperkirakan tiba di halte beserta ETA.
- **Passenger Flow Analytics** – menyediakan ringkasan aktivitas penumpang berdasarkan halte dan waktu.

## Teknologi

- **PocketBase** – backend, REST API, autentikasi, dan realtime.
- **SQLite** – penyimpanan data.
- **Docker Compose** – menjalankan layanan.
- **Nginx** – gateway dan pembatasan request.
- **Cloudflare Tunnel** – menyediakan akses API dari internet.

## Arsitektur

Layanan dijalankan menggunakan Docker Compose pada STB.

```text
Internet
   |
Cloudflare Tunnel
   |
Nginx Gateway
   |
PocketBase
   |
SQLite
```

PocketBase menangani data dan proses utama Bis.In, sedangkan Nginx menjadi pintu masuk API. Cloudflare Tunnel digunakan agar API dapat diakses dari luar jaringan lokal tanpa membuka port secara langsung.

## Akses API

Base URL:

- Publik: `https://bisin.stei.fun`
- Lokal: `http://192.168.1.61`

Gunakan URL publik untuk akses dari luar jaringan, dan URL lokal hanya saat berada di jaringan yang sama dengan STB.

Untuk menggunakan API, ada tiga jenis akses:

| Akses | Keterangan |
|---|---|
| Publik | Digunakan untuk membaca data referensi (rute, halte, bus), okupansi, dan posisi bus |
| Token login atau API Key | Dibutuhkan untuk melihat kedatangan bus (`/api/bisin/arrivals`). Pengguna memakai token login, kelompok mitra memakai API Key kelompoknya |
| API Key | Dibutuhkan untuk mengirim event penumpang dan memperbarui posisi bus (atau token login operator) |
| Operator | Digunakan untuk mengakses analitik dan riwayat aktivitas penumpang |

API Key dikirim melalui header `X-API-Key`, sedangkan token login dikirim melalui header `Authorization`. Tanpa kredensial yang sesuai, server mengembalikan `401`; pengguna yang bukan operator mendapat `403` pada endpoint operator. Setiap kelompok mitra mendapat satu API Key sendiri yang dapat dinonaktifkan tanpa memengaruhi kelompok lain.

Dokumentasi interaktif (Swagger UI) tersedia di `https://bisin.stei.fun/api/docs`.

API memiliki batas 20 request per detik untuk setiap alamat IP, dengan burst hingga 40 request. Jika melewati batas tersebut, server akan mengembalikan status `429`.

## Endpoint

Berikut beberapa endpoint yang tersedia:

| Method | Endpoint | Akses | Fungsi |
|---|---|---|---|
| GET | `/api/health` | Publik | Memeriksa status server |
| GET | `/api/bisin/arrivals?stop_id=` | Token login atau API Key | Melihat bus yang akan tiba di halte |
| POST | `/api/bisin/events` | API Key | Mencatat aktivitas penumpang |
| POST | `/api/bisin/location` | API Key | Memperbarui posisi bus |
| GET | `/api/bisin/analytics` | Operator | Melihat analitik penumpang |
| GET | `/api/collections/passenger_events/records` | Operator | Melihat riwayat aktivitas penumpang |
| POST | `/api/collections/users/auth-with-password` | Publik | Login pengguna (penumpang atau operator); mengembalikan token |

Data referensi dan status bus juga dapat diakses melalui endpoint collection PocketBase, seperti:

- `routes`
- `stops`
- `route_stops`
- `buses`
- `trips`
- `bus_locations`
- `occupancy`

Spesifikasi endpoint yang lebih lengkap tersedia di file [`openapi.yaml`](openapi.yaml).

## Contoh Penggunaan

Ganti `BASE` dengan alamat server, `KUNCI` dengan API Key, dan setiap ID dengan ID data yang tersedia di database.

**1. Memeriksa server**

```bash
curl BASE/api/health
```

**2. Melihat bus yang akan tiba di halte**

```bash
curl "BASE/api/bisin/arrivals?stop_id=ID_HALTE" \
  -H "X-API-Key: KUNCI"
```

Response berisi daftar bus, estimasi kedatangan, jarak, dan informasi okupansi. Tanpa `X-API-Key` (atau token login pengguna di header `Authorization`), server menjawab `401`.

**3. Mencatat penumpang naik**

```bash
curl -X POST BASE/api/bisin/events \
  -H "Content-Type: application/json" \
  -H "X-API-Key: KUNCI" \
  -d '{
    "event_id": "evt-0001",
    "bus_id": "ID_BUS",
    "trip_id": "ID_TRIP",
    "stop_id": "ID_HALTE",
    "jenis": "board"
  }'
```

Server akan memvalidasi event dan memperbarui jumlah penumpang pada bus terkait.

Setiap event menggunakan `event_id` unik untuk mencegah aktivitas yang sama dihitung lebih dari satu kali.

**4. Memperbarui posisi bus**

```bash
curl -X POST BASE/api/bisin/location \
  -H "Content-Type: application/json" \
  -H "X-API-Key: KUNCI" \
  -d '{
    "bus_id": "ID_BUS",
    "latitude": -6.9147,
    "longitude": 107.6098,
    "speed": 30
  }'
```

**5. Melihat data secara realtime**

PocketBase menyediakan Realtime Subscription melalui SSE pada `/api/realtime`. Fitur ini dapat digunakan untuk menerima perubahan data pada collection `bus_locations` dan `occupancy`.

## Aturan Penghitungan Okupansi

Jumlah penumpang diperbarui berdasarkan aktivitas naik dan turun:

```text
Jumlah sekarang = Jumlah sebelumnya + Penumpang naik - Penumpang turun
```

Persentase okupansi dihitung dari jumlah penumpang dibandingkan dengan kapasitas bus.

Kategori yang digunakan:

| Kategori | Persentase |
|---|---|
| `lengang` | Di bawah 40% |
| `sedang` | 40% – kurang dari 70% |
| `ramai` | 70% – kurang dari 100% |
| `penuh` | 100% atau lebih |

Server juga memvalidasi pada setiap event:

- Jumlah penumpang tidak boleh negatif: penumpang turun melebihi jumlah di bus ditolak.
- Jumlah penumpang tidak boleh melebihi kapasitas: penumpang naik ke bus yang sudah penuh ditolak dengan status `400` dan pesan `Bus sudah penuh (kapasitas N)`. Persentase tidak pernah melebihi 100%.
- Event yang sama (`event_id` sama) tidak diproses dua kali; pengiriman ulang dijawab `duplicate: true`.
- Perubahan okupansi dan pencatatan event disimpan dalam satu transaksi.

## Menjalankan Proyek

Pastikan Docker dan Docker Compose sudah tersedia.

Clone repository:

```bash
git clone https://github.com/rndheva/pocketbase-server.git
cd pocketbase-server
```

Salin file konfigurasi:

```bash
cp .env.example .env
```

Isi konfigurasi yang diperlukan, termasuk `TUNNEL_TOKEN` dan `BISIN_API_KEY`.

Jalankan layanan:

```bash
docker compose up -d
```

Untuk mengisi data awal dan menjalankan simulasi, tersedia beberapa script di folder `scripts/`:

- `import_seed.ps1` – memasukkan data awal ke database kosong (memakai `seed-data.json`).
- `ganti_seed.ps1` – mengganti seluruh data rute, halte, bus, trip, posisi, dan aktivitas dengan isi file seed (bawaan: `seed-metrojabartrans.json`, rute nyata Metro Jabar Trans). Perlu login superuser dan konfirmasi `GANTI`; akun pengguna dan API key tidak disentuh. Opsi `-HanyaCek` hanya menampilkan ringkasan.
- `simulate.ps1` – menjalankan simulasi pergerakan bus dan aktivitas penumpang. API Key dibaca dari variabel lingkungan `BISIN_API_KEY`.

Skenario simulasi dipilih dengan `-Skenario`: `normal` (bawaan), `jam-sibuk`, `sepi`, `penuh`, `bocor`, atau `campuran` (setiap bus memakai skenario berbeda). Opsi `-UjiPenolakan` menyisipkan kasus uji penolakan: naik saat bus penuh, turun saat bus kosong, dan event ganda. Contoh:

```powershell
$env:BISIN_API_KEY = "ISI_KUNCI"
.\scripts\simulate.ps1 -Base https://bisin.stei.fun -Skenario campuran
```

## Layanan Integrasi dan Aplikasi Mobile

- **Layanan integrasi** (Cloudflare Workers, di luar STB) menggabungkan Bis.In dengan OnTime (Duo Trio) dan DELIGHT TRAVEL (sabeb). Dokumentasi, kesepakatan antarkelompok, dan cara deploy ada di [`integrasi-worker/README.txt`](integrasi-worker/README.txt). URL: `https://bisin-integrasi.bisin.workers.dev`.
- **Aplikasi mobile** (Expo / React Native) ada di folder [`mobile/`](mobile/); cara menjalankan, membangun APK, dan akun demo (penumpang dan operator) ada di [`mobile/README.md`](mobile/README.md).

## Sumber Data dan Atribusi

- **Rute dan halte nyata.** Rute Koridor 2, 3, dan 4 Metro Jabar Trans beserta halte (nama dan koordinat) dan bentuk jalurnya diambil dari data OpenStreetMap melalui daftar rute Transport for Bandung ([transportforbandung.org/peta-interaktif](https://transportforbandung.org/peta-interaktif)). Isinya ada di `scripts/seed-metrojabartrans.json` (3 koridor yang dipakai); `scripts/seed-metrojabartrans-lengkap.json` memuat 6 koridor.
- **Atribusi dan lisensi.** Data rute dan halte © OpenStreetMap contributors dan Transport for Bandung, dilisensikan di bawah [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/). Peta dasar pada aplikasi mobile bersumber dari OpenFreeMap, OpenMapTiles, dan OpenStreetMap.
- **Data simulasi.** Posisi bus, jumlah penumpang, plat nomor, dan kapasitas bus tidak berasal dari perangkat sungguhan; semuanya dihasilkan oleh `simulate.ps1`.

## Catatan

- Rute dan halte merupakan data nyata (lihat bagian Sumber Data dan Atribusi). Data bus, posisi bus, dan aktivitas penumpang merupakan data simulasi.
- ETA dihitung berdasarkan jarak garis lurus dan kecepatan bus. Jika kecepatan tidak tersedia, sistem menggunakan asumsi 25 km/jam.
- ETA belum memperhitungkan kondisi lalu lintas maupun jalur jalan sebenarnya.
- API Key dan kredensial operator tidak disimpan di repository.

## Pengembang

Proyek ini dikembangkan oleh:

- **Naufalziyadh Alif Bintang S** – 18224077
- **Raditya Nanda Dhevara** – 18224111

Institut Teknologi Bandung  
Mata Kuliah Teknologi Sistem Terintegrasi dan PWAM.