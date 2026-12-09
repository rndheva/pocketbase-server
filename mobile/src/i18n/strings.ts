// Kamus teks dua bahasa (Indonesia + Inggris) untuk seluruh layar.
// Cara pakai di layar: const { t } = useLanguage(); lalu t('home.busTypes').
// "en" bertipe sama dengan "id", jadi kalau ada kunci yang lupa diterjemahkan,
// TypeScript langsung memberi error.
// Nama status okupansi (low / light / medium / high) sengaja tidak diterjemahkan.

export type Lang = 'id' | 'en';

const id = {
  // Tab
  'tab.home': 'Beranda',
  'tab.map': 'Peta',
  'tab.analytics': 'Analitik',
  'tab.simulator': 'Simulator',
  'tab.account': 'Akun',

  // Umum
  'lang.label': 'Bahasa',
  'common.retry': 'Coba lagi',
  'common.loadError': 'Gagal memuat data.',

  // Beranda
  'home.greeting': 'Halo, {name}',
  'home.busTypes': 'Jenis bus',
  'home.busTypes.sub': 'Pilih rute untuk melihat jalur, halte, dan bus di peta.',
  'home.viewOnMap': 'Lihat di peta ›',
  'home.noRoutes': 'Belum ada data rute.',
  'home.attractions': 'Atraksi sekitar',
  'home.attractions.sub': 'Tempat menarik dekat kamu. Saat ini contoh data, nanti dari DELIGHT Travel.',
  'home.attractions.empty': 'Belum ada atraksi di sekitar.',
  'home.away': '{d} dari kamu',
  'home.themeMap': 'Peta tematik',
  'home.themeMap.sub': 'Pilih tema untuk melihat tempatnya di peta. Filter akan aktif di tab Peta.',
  'home.openMap': 'Buka peta',
  'map.selectRoute': 'Pilih rute',
  'map.allRoutes': 'Semua rute',
  'map.destination': 'Tujuan {d}',
  'map.arrival': 'Kedatangan bus',
  'map.close': 'Tutup',
  'map.arrived': 'Tiba',
  'map.minutes': '{n} mnt',
  'map.hintSelected': 'Ketuk halte untuk melihat bus yang akan tiba',
  'map.hintAll': 'Ketuk halte atau pilih rute untuk melihat jalurnya',
  'map.noBusRoute': 'Belum ada bus di rute ini.',
  'map.noBusAny': 'Belum ada bus yang beroperasi.',
  'map.noArrivals': 'Belum ada bus menuju halte ini.',
  'map.noRoutes': 'Belum ada data rute.',
  'map.routeError': 'Gagal memuat rute.',
  'map.busError': 'Gagal memperbarui posisi bus.',
  'map.arrivalError': 'Gagal memuat kedatangan bus.',
  'map.locDenied': 'Izin lokasi ditolak. Aktifkan di pengaturan HP.',
  'map.locFail': 'Lokasi tidak bisa didapat. Pastikan GPS aktif.',
  'map.myLocation': 'Lokasi saya',

  // Kategori tempat (peta tematik dan atraksi)
  'category.budaya': 'Budaya',
  'category.alam': 'Alam',
  'category.kuliner': 'Kuliner',
  'category.hiburan': 'Hiburan',
  'category.belanja': 'Belanja',
  'category.minimarket': 'Alfamart & Indomaret',
  'category.spbu': 'SPBU',
  'category.traffic': 'Macet & banjir',

  // Wilayah rute
  'region.kota': 'Kota',
  'region.utara': 'Utara',
  'region.timur': 'Timur',
  'region.selatan': 'Selatan',

  // Akun
  'account.title': 'Akun',
  'account.role': 'Peran',
  'account.role.penumpang': 'Penumpang',
  'account.role.operator': 'Operator (pengemudi)',
  'account.changePhoto': 'Ubah foto',
  'account.removePhoto': 'Hapus foto',
  'account.photoNote': 'Foto hanya disimpan di HP ini, tidak dikirim ke server.',
  'account.photoError': 'Foto tidak bisa dibuka. Coba lagi.',
  'account.language': 'Bahasa',
  'account.report': 'Laporan & keluhan',
  'account.privacy': 'Kebijakan privasi',
  'account.terms': 'Syarat & ketentuan',
  'account.about': 'Tentang bis.in',
  'account.logout': 'Keluar',
  'about.version': 'Versi {v}',

  // Form laporan dan keluhan
  'report.intro':
    'Ceritakan masalah atau masukanmu. Saat ini laporan hanya disimpan di HP ini sebagai contoh dan belum dikirim ke server.',
  'report.category': 'Kategori',
  'report.cat.bus': 'Bus',
  'report.cat.route': 'Rute & halte',
  'report.cat.app': 'Aplikasi',
  'report.cat.safety': 'Keselamatan',
  'report.cat.other': 'Lainnya',
  'report.message': 'Pesan',
  'report.placeholder': 'Tulis laporan atau keluhanmu...',
  'report.send': 'Kirim',
  'report.err.category': 'Pilih salah satu kategori.',
  'report.err.messageEmpty': 'Pesan wajib diisi.',
  'report.err.messageShort': 'Pesan minimal {min} karakter.',
  'report.err.messageLong': 'Pesan maksimal {max} karakter.',
  'report.error': 'Gagal mengirim laporan. Coba lagi.',
  'report.done.title': 'Laporan tercatat',
  'report.done.body': 'Terima kasih. Laporanmu disimpan di HP ini sebagai contoh.',
  'report.done.another': 'Buat laporan lain',
};

export type StringKey = keyof typeof id;

const en: Record<StringKey, string> = {
  'tab.home': 'Home',
  'tab.map': 'Map',
  'tab.analytics': 'Analytics',
  'tab.simulator': 'Simulator',
  'tab.account': 'Account',

  'lang.label': 'Language',
  'common.retry': 'Try again',
  'common.loadError': 'Failed to load data.',

  'home.greeting': 'Hello, {name}',
  'home.busTypes': 'Bus types',
  'home.busTypes.sub': 'Pick a route to see its path, stops, and buses on the map.',
  'home.viewOnMap': 'View on map ›',
  'home.noRoutes': 'No route data yet.',
  'home.attractions': 'Nearby attractions',
  'home.attractions.sub': 'Interesting places near you. Sample data for now, later from DELIGHT Travel.',
  'home.attractions.empty': 'No attractions nearby yet.',
  'home.away': '{d} away',
  'home.themeMap': 'Themed map',
  'home.themeMap.sub': 'Pick a theme to see its places on the map. Filters will work in the Map tab.',
  'home.openMap': 'Open map',
  'map.selectRoute': 'Select Route',
  'map.allRoutes': 'All routes',
  'map.destination': 'To {d}',
  'map.arrival': 'Bus arrival',
  'map.close': 'Close',
  'map.arrived': 'Arriving',
  'map.minutes': '{n} min',
  'map.hintSelected': 'Tap a stop to see buses arriving',
  'map.hintAll': 'Tap a stop, or pick a route to see its path',
  'map.noBusRoute': 'No buses on this route yet.',
  'map.noBusAny': 'No buses are running yet.',
  'map.noArrivals': 'No buses heading to this stop.',
  'map.noRoutes': 'No route data yet.',
  'map.routeError': 'Failed to load routes.',
  'map.busError': 'Failed to update bus positions.',
  'map.arrivalError': 'Failed to load bus arrivals.',
  'map.locDenied': 'Location permission denied. Enable it in phone settings.',
  'map.locFail': 'Could not get your location. Make sure GPS is on.',
  'map.myLocation': 'My location',

  'category.budaya': 'Culture',
  'category.alam': 'Nature',
  'category.kuliner': 'Food',
  'category.hiburan': 'Entertainment',
  'category.belanja': 'Shopping',
  'category.minimarket': 'Alfamart & Indomaret',
  'category.spbu': 'Gas station',
  'category.traffic': 'Traffic & flood',

  'region.kota': 'City',
  'region.utara': 'North',
  'region.timur': 'East',
  'region.selatan': 'South',

  'account.title': 'Account',
  'account.role': 'Role',
  'account.role.penumpang': 'Passenger',
  'account.role.operator': 'Operator (driver)',
  'account.changePhoto': 'Change photo',
  'account.removePhoto': 'Remove photo',
  'account.photoNote': 'Your photo is only kept on this phone and is not sent to the server.',
  'account.photoError': 'The photo could not be opened. Please try again.',
  'account.language': 'Language',
  'account.report': 'Report & complaint',
  'account.privacy': 'Privacy policy',
  'account.terms': 'Terms & conditions',
  'account.about': 'About bis.in',
  'account.logout': 'Sign out',
  'about.version': 'Version {v}',

  'report.intro':
    'Tell us about a problem or give feedback. For now, reports are only kept on this phone as a sample and are not sent to a server.',
  'report.category': 'Category',
  'report.cat.bus': 'Bus',
  'report.cat.route': 'Routes & stops',
  'report.cat.app': 'App',
  'report.cat.safety': 'Safety',
  'report.cat.other': 'Other',
  'report.message': 'Message',
  'report.placeholder': 'Write your report or complaint...',
  'report.send': 'Send',
  'report.err.category': 'Please choose a category.',
  'report.err.messageEmpty': 'The message is required.',
  'report.err.messageShort': 'The message must be at least {min} characters.',
  'report.err.messageLong': 'The message must be at most {max} characters.',
  'report.error': 'Could not send the report. Please try again.',
  'report.done.title': 'Report saved',
  'report.done.body': 'Thank you. Your report is kept on this phone as a sample.',
  'report.done.another': 'Write another report',
};

export const STRINGS = { id, en };

// Mengambil teks, lalu mengganti {nama} dengan nilainya. Kunci yang tidak ada di bahasa
// terpilih memakai bahasa Indonesia, lalu kuncinya sendiri (supaya tidak pernah kosong).
export function translate(
  lang: Lang,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const text =
    (STRINGS[lang] as Record<string, string>)[key] ??
    (STRINGS.id as Record<string, string>)[key] ??
    key;
  return vars ? text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m)) : text;
}

export function hasString(key: string): boolean {
  return key in STRINGS.id;
}
