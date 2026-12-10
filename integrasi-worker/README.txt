BIS.IN INTEGRASI
Layanan integrasi Bis.In dengan OnTime (kelompok Duo Trio) dan DELIGHT TRAVEL (kelompok sabeb)
II3160 Teknologi Sistem Terintegrasi x II3140 Pengembangan Aplikasi Web & Mobile, kelompok k01-BisIn

URL layanan integrasi : https://bisin-integrasi.bisin.workers.dev
URL microservice inti : https://bisin.stei.fun (STB)
Repository            : https://github.com/rndheva/pocketbase-server (folder integrasi-worker/)
Platform              : Cloudflare Workers (di luar STB)


1. RINGKASAN

Layanan ini menggabungkan data tiga sistem menjadi fitur baru untuk penumpang bus:

  - Berangkat ke halte : kapan penumpang harus berangkat dari posisinya agar tidak
                         ketinggalan bus. Menggabungkan kedatangan bus dari Bis.In
                         dengan waktu perjalanan ke halte dari OnTime.
  - ETA halte          : daftar bus menuju halte dengan estimasi waktu perjalanan
                         dari OnTime.
  - Atraksi sekitar    : tempat menarik dari DELIGHT TRAVEL beserta halte Bis.In
                         terdekat dari tiap tempat.
  - Kondisi sekitar    : cuaca dan saran dari DELIGHT TRAVEL beserta halte terdekat.

Alur:

  Aplikasi Bis.In --> Layanan Integrasi (Cloudflare Workers)
                         |-- Bis.In API (STB)   halte, kedatangan bus, posisi bus
                         |-- OnTime /predict    waktu perjalanan dan jam berangkat
                         `-- DELIGHT TRAVEL     /context dan /places/nearby


2. MENGAPA TIDAK DI STB

  - STB hanya memiliki memori terbatas; PocketBase dibatasi 384 MB dan 0,5 CPU.
  - Panggilan ke OnTime membutuhkan 2 sampai 5 detik. Bila dijalankan di STB,
    permintaan yang menunggu mitra ikut menahan sumber daya layanan inti.
  - Ketentuan tugas meminta layanan integrasi di-deploy di luar STB.
  - Cloudflare Workers gratis, selalu aktif, memakai https, dan kunci mitra
    disimpan sebagai secret sehingga tidak ada di repository maupun aplikasi.


3. ENDPOINT

Semua endpoint memakai GET dan mengembalikan JSON. Awalan /api/integrasi juga
diterima, misalnya /api/integrasi/atraksi sama dengan /atraksi.

  GET /                    status layanan dan mitra yang aktif
  GET /health              pemeriksaan kesehatan
  GET /berangkat-ke-halte  wajib login Bis.In atau X-API-Key
  GET /eta-halte           wajib login Bis.In atau X-API-Key
  GET /atraksi             publik
  GET /kondisi-sekitar     publik

3.1 GET /berangkat-ke-halte
  Parameter:
    stop_id  wajib, ID halte Bis.In
    lat, lng wajib, posisi penumpang
    moda     opsional: jalan (bawaan), motor, mobil
    tiba     opsional, waktu tiba yang diinginkan (ISO 8601, paling jauh 7 hari)
  Tanpa tiba (mode "sekarang"): daftar sampai 3 bus yang masih terkejar, berisi
    tiba_di_halte, berangkat_paling_lambat, berangkat_dalam_menit, dan saran.
    Waktu sudah termasuk cadangan 2 menit menunggu di halte.
  Dengan tiba (mode "rencana"): berangkat_paling_lambat dan slot pilihan jam
    berangkat dari OnTime.
  perjalanan_ke_halte.sumber bernilai "ontime" atau "perkiraan".

3.2 GET /eta-halte?stop_id=
  Daftar bus menuju halte. Untuk sampai 5 bus terdekat, waktu perjalanan diminta
  ke OnTime; bila tidak tersedia, dipakai ETA dari Bis.In (sumber_eta "bisin").

3.3 GET /atraksi?lat=&lng=[&radius=&category=]
  Sampai 30 tempat terdekat dari DELIGHT TRAVEL, masing-masing dengan
  jarak_dari_kamu_m dan halte_terdekat. Kategori: budaya, alam, kuliner,
  hiburan, belanja. Data berasal dari OpenStreetMap contributors (ODbL) dan
  atribusinya disertakan pada field atribusi.

3.4 GET /kondisi-sekitar?lat=&lng=
  Cuaca, peluang hujan, saran, dan waktu terbaik dalam 6 jam dari DELIGHT
  TRAVEL, ditambah halte Bis.In terdekat.

3.5 Kode status
  200 berhasil, termasuk saat mitra mati (lihat bagian 5)
  400 parameter tidak valid
  401 belum login atau X-API-Key tidak aktif
  404 halte atau endpoint tidak ditemukan
  405 metode selain GET
  429 Bis.In API sedang membatasi laju
  502 Bis.In API tidak dapat dihubungi

3.6 Contoh request
  curl https://bisin-integrasi.bisin.workers.dev/

  curl "https://bisin-integrasi.bisin.workers.dev/atraksi?lat=-6.9175&lng=107.6191&category=kuliner"

  curl "https://bisin-integrasi.bisin.workers.dev/berangkat-ke-halte?stop_id=ID_HALTE&lat=-6.915&lng=107.608&moda=jalan" \
    -H "Authorization: TOKEN_LOGIN_BISIN"

  curl "https://bisin-integrasi.bisin.workers.dev/berangkat-ke-halte?stop_id=ID_HALTE&lat=-6.915&lng=107.608&moda=motor&tiba=2026-12-12T08:00:00Z" \
    -H "Authorization: TOKEN_LOGIN_BISIN"


4. KESEPAKATAN DENGAN KELOMPOK LAIN

4.1 OnTime (kelompok Duo Trio)
  Yang dipakai Bis.In:
    POST https://duotrio.stei.fun/api/predict
    Header : X-API-Key berisi kunci partner yang diberikan OnTime
    Body   : {"origin":[lat,lng], "destination":[lat,lng],
              "vehicle":"motorcycle|car|walk", "targetArrival":"ISO 8601 dengan zona"}
    Respons: slots (departure, durationMinutes, confidence, meetsTarget),
             latestSafe, fastest, bufferMinutes
    Batas  : 12 permintaan per detik; targetArrival di masa depan, paling jauh 7 hari
  Yang diberikan Bis.In:
    API key kelompok "ontime" pada collection api_keys untuk memanggil
    GET https://bisin.stei.fun/api/bisin/arrivals (kedatangan dan okupansi bus).
    Kunci dapat dinonaktifkan tanpa memengaruhi kelompok lain.
  Catatan:
    Moda jalan kaki sedang ditambahkan oleh OnTime. Sampai tersedia, Bis.In memakai
    perkiraan jarak. Nama moda dapat disesuaikan tanpa mengubah kode melalui
    variabel ONTIME_VEHICLE_JALAN.

4.2 DELIGHT TRAVEL (kelompok sabeb)
  Yang dipakai Bis.In:
    GET https://sabeb.stei.fun/api/context?lat=&lng=           cuaca dan saran
    GET https://sabeb.stei.fun/api/places/nearby?lat=&lng=     tempat sekitar
    Kedua endpoint publik sehingga tidak memerlukan kunci. Bila kebijakan berubah,
    kunci dipasang sebagai secret DELIGHT_KEY tanpa mengubah kode.
    Atribusi OpenStreetMap contributors (ODbL) wajib ditampilkan di aplikasi.
  Yang diberikan Bis.In:
    API key kelompok "delight-travel" untuk GET /api/bisin/arrivals, serta data
    rute dan halte publik pada collection routes, stops, dan route_stops.


5. KETAHANAN TERHADAP GANGGUAN

  Timeout   OnTime 8 detik per panggilan dengan anggaran total 9 detik per
            permintaan; DELIGHT 6 detik (context) dan 15 detik (places);
            Bis.In 10 detik.
  Cache     Hasil mitra disimpan sementara: OnTime 1 sampai 2 menit (berlaku
            sampai 10 menit bila mitra gagal), DELIGHT context 10 menit,
            places 1 jam. Data halte Bis.In disimpan 10 menit.
  Fallback  OnTime mati      : waktu perjalanan memakai perkiraan jarak dan
                               ETA memakai perhitungan Bis.In.
            DELIGHT mati     : data cache terakhir; bila tidak ada, daftar kosong.
            Bis.In mati      : 502 dengan pesan yang jelas.
  Pesan     Setiap respons memuat field sumber (ok, cache, unavailable,
            tidak_dipakai) dan pesan yang dapat ditampilkan ke pengguna.
            Aplikasi tidak menerima error saat mitra mati.


6. KEAMANAN

  - Kunci OnTime disimpan sebagai secret Cloudflare (ONTIME_KEY), tidak ada di
    repository maupun aplikasi.
  - Endpoint yang memanggil OnTime mewajibkan login Bis.In atau X-API-Key aktif.
    Pemeriksaan dilakukan ke Bis.In sebelum OnTime dipanggil, sehingga pihak tanpa
    akses tidak dapat menghabiskan kuota mitra.
  - Header Authorization dan X-API-Key hanya diteruskan ke Bis.In, tidak ke mitra.


7. CARA MENJALANKAN DAN DEPLOY

  cd integrasi-worker
  npm install
  npx wrangler login
  npx wrangler deploy
  npx wrangler secret put ONTIME_KEY

  Variabel pada wrangler.toml: BISIN_BASE, ONTIME_BASE, DELIGHT_BASE.
  Secret: ONTIME_KEY (wajib), DELIGHT_KEY (opsional).
  Pengembangan lokal: buat berkas .dev.vars berisi ONTIME_KEY=..., lalu npx wrangler dev.


8. BUKTI PEMANGGILAN

  Setiap panggilan ke mitra dicatat dalam log berformat JSON:
    {"mitra":"OnTime","url":".../predict","status":200,"ms":2311}
    {"mitra":"DELIGHT","url":".../places/nearby?...","error":"...","ms":6001}
  Log dapat dilihat langsung dengan:
    npx wrangler tail
  atau pada dashboard Cloudflare: Workers & Pages > bisin-integrasi > Logs.


9. KETERBATASAN

  - Cache disimpan di memori Worker sehingga dapat hilang sewaktu-waktu; akibatnya
    hanya panggilan berikutnya yang lebih lambat.
  - Log Cloudflare mencatat koordinat yang dikirim ke mitra; log hanya dapat
    dilihat pemilik akun.
  - Data bus, halte, dan penumpang Bis.In masih berupa data simulasi.
