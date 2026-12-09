// Isi halaman Kebijakan privasi, Syarat & ketentuan, dan Tentang bis.in (dua bahasa).
// Ditulis apa adanya sesuai kondisi aplikasi: proyek kuliah dengan data simulasi.

import type { Lang } from './strings';

export type LegalSection = { heading: string; body: string };
export type LegalPages = { privacy: LegalSection[]; terms: LegalSection[]; about: LegalSection[] };

export const LEGAL: Record<Lang, LegalPages> = {
  id: {
    privacy: [
      {
        heading: 'Data yang kami simpan',
        body: 'Akun bis.in berisi nama, email, dan peran (penumpang atau operator). Akun dibuat dan dikelola oleh admin server. Kata sandi tidak disimpan di aplikasi, hanya dikirim ke server saat masuk.',
      },
      {
        heading: 'Foto profil',
        body: 'Foto profil hanya disimpan di HP ini selama kamu masuk. Foto tidak dikirim ke server dan hilang saat kamu keluar.',
      },
      {
        heading: 'Lokasi',
        body: 'Aplikasi dapat memakai lokasimu untuk menunjukkan posisimu di peta dan tempat di sekitarmu. Koordinat dapat dikirim ke layanan mitra (DELIGHT Travel dan OnTime) hanya untuk mencari tempat atau kondisi di sekitarmu. Server bis.in tidak menyimpan riwayat lokasimu.',
      },
      {
        heading: 'Data keterisian bus',
        body: 'Jumlah penumpang dicatat sebagai angka naik dan turun per bus dan halte, tanpa identitas penumpang.',
      },
      {
        heading: 'Laporan dan keluhan',
        body: 'Saat ini laporan hanya disimpan sementara di HP ini sebagai contoh dan belum dikirim ke server.',
      },
      {
        heading: 'Proyek kuliah',
        body: 'bis.in dibuat untuk Tugas Besar TST dan PWAM. Data bus adalah simulasi. Jangan memasukkan data pribadi asli yang sensitif.',
      },
    ],
    terms: [
      {
        heading: 'Penggunaan',
        body: 'bis.in menampilkan perkiraan keterisian dan posisi bus. Data bersifat simulasi sehingga tidak boleh dijadikan dasar keputusan perjalanan atau keselamatan yang sebenarnya.',
      },
      {
        heading: 'Akun',
        body: 'Akun dibuat oleh admin. Jaga kerahasiaan kata sandimu dan keluar dari akun jika memakai perangkat bersama.',
      },
      {
        heading: 'Simulator (operator)',
        body: 'Simulator hanya untuk demo dan menggantikan tombol dan pembaca kartu di bus. Pencatatan lewat Simulator mengubah data yang dilihat semua pengguna. Operator bertanggung jawab atas data yang dicatatnya.',
      },
      {
        heading: 'Ketersediaan layanan',
        body: 'Server berjalan di perangkat kampus tanpa jaminan ketersediaan. Layanan dapat berhenti atau berubah sewaktu-waktu.',
      },
      {
        heading: 'Layanan pihak ketiga',
        body: 'Peta memakai data OpenStreetMap contributors dan OpenFreeMap. Tempat sekitar berasal dari DELIGHT Travel dan kondisi jalan dari OnTime. Penggunaannya tunduk pada ketentuan masing-masing penyedia.',
      },
    ],
    about: [
      {
        heading: 'Apa itu bis.in?',
        body: 'Aplikasi untuk melihat posisi dan keterisian bus kota secara langsung, serta analitik arus penumpang untuk operator.',
      },
      {
        heading: 'Dibuat untuk',
        body: 'Tugas Besar TST dan PWAM, Institut Teknologi Bandung. Bagian mobile memakai Expo dan React Native, bagian server memakai PocketBase.',
      },
      {
        heading: 'Sumber data dan peta',
        body: 'Peta: OpenStreetMap contributors, OpenFreeMap, OpenMapTiles. Jalur rute dihitung dengan OSRM dari data OpenStreetMap. Tempat sekitar: DELIGHT Travel. Kondisi jalan: OnTime. Data bus adalah simulasi.',
      },
    ],
  },
  en: {
    privacy: [
      {
        heading: 'Data we store',
        body: 'A bis.in account contains a name, an email and a role (passenger or operator). Accounts are created and managed by the server admin. Your password is not stored in the app, it is only sent to the server when you sign in.',
      },
      {
        heading: 'Profile photo',
        body: 'Your profile photo is only kept on this phone while you are signed in. It is not sent to the server and is removed when you sign out.',
      },
      {
        heading: 'Location',
        body: 'The app can use your location to show where you are on the map and places around you. Coordinates may be sent to partner services (DELIGHT Travel and OnTime) only to look up places or conditions around you. The bis.in server does not keep your location history.',
      },
      {
        heading: 'Bus occupancy data',
        body: 'Passengers are recorded as boarding and alighting counts per bus and stop, without passenger identity.',
      },
      {
        heading: 'Reports and complaints',
        body: 'For now, reports are only kept temporarily on this phone as a sample and are not sent to a server.',
      },
      {
        heading: 'University project',
        body: 'bis.in was built for the TST and PWAM course project. Bus data is simulated. Please do not enter sensitive real personal data.',
      },
    ],
    terms: [
      {
        heading: 'Use of the app',
        body: 'bis.in shows estimated bus occupancy and positions. The data is simulated, so it must not be used for real travel or safety decisions.',
      },
      {
        heading: 'Accounts',
        body: 'Accounts are created by the admin. Keep your password private and sign out when using a shared device.',
      },
      {
        heading: 'Simulator (operators)',
        body: 'The Simulator is for demos only and replaces the buttons and card reader on the bus. Recording through the Simulator changes the data every user sees. Operators are responsible for the data they record.',
      },
      {
        heading: 'Service availability',
        body: 'The server runs on campus hardware with no availability guarantee. The service may stop or change at any time.',
      },
      {
        heading: 'Third-party services',
        body: 'The map uses data from OpenStreetMap contributors and OpenFreeMap. Nearby places come from DELIGHT Travel and road conditions from OnTime. Their use is subject to each provider\'s own terms.',
      },
    ],
    about: [
      {
        heading: 'What is bis.in?',
        body: 'An app to see the position and occupancy of city buses live, plus passenger-flow analytics for operators.',
      },
      {
        heading: 'Made for',
        body: 'The TST and PWAM course project at Institut Teknologi Bandung. The mobile app uses Expo and React Native, the server uses PocketBase.',
      },
      {
        heading: 'Data and map sources',
        body: 'Map: OpenStreetMap contributors, OpenFreeMap, OpenMapTiles. Route paths were computed with OSRM from OpenStreetMap data. Nearby places: DELIGHT Travel. Road conditions: OnTime. Bus data is simulated.',
      },
    ],
  },
};
