// Tes untuk aturan validasi form (login dan jumlah turun).
// Jalankan dengan: npm test

import {
  REPORT_CATEGORIES,
  REPORT_MAX_LENGTH,
  REPORT_MIN_LENGTH,
  validateAlighting,
  validateEmail,
  validateLogin,
  validatePassword,
  validateReport,
} from '../validators';

describe('validateEmail', () => {
  it('menolak email kosong', () => {
    expect(validateEmail('')).toBe('Email wajib diisi.');
    expect(validateEmail('   ')).toBe('Email wajib diisi.');
  });

  it('menolak format email yang salah', () => {
    expect(validateEmail('budi')).toBe('Format email tidak valid.');
    expect(validateEmail('budi@bisin')).toBe('Format email tidak valid.');
  });

  it('menerima email yang benar (spasi di pinggir diabaikan)', () => {
    expect(validateEmail('penumpang@bisin.id')).toBe('');
    expect(validateEmail('  operator@bisin.id ')).toBe('');
  });
});

describe('validatePassword', () => {
  it('menolak kata sandi kosong', () => {
    expect(validatePassword('')).toBe('Kata sandi wajib diisi.');
  });

  it('menolak kata sandi kurang dari 6 karakter', () => {
    expect(validatePassword('12345')).toBe('Kata sandi minimal 6 karakter.');
  });

  it('menerima kata sandi 6 karakter atau lebih', () => {
    expect(validatePassword('123456')).toBe('');
  });
});

describe('validateLogin', () => {
  it('mengembalikan error untuk setiap kolom', () => {
    expect(validateLogin({ email: '', password: '' })).toEqual({
      email: 'Email wajib diisi.',
      password: 'Kata sandi wajib diisi.',
    });
  });

  it('tidak ada error kalau semua benar', () => {
    expect(validateLogin({ email: 'a@b.co', password: 'rahasia' })).toEqual({
      email: '',
      password: '',
    });
  });
});

describe('validateAlighting (jumlah turun)', () => {
  const PENUMPANG = 12;

  it('menolak isian kosong', () => {
    expect(validateAlighting('', PENUMPANG)).toBe('Jumlah turun wajib diisi.');
  });

  it.each(['abc', '2.5', '-1', '3 orang'])('menolak bukan bilangan bulat: "%s"', (isian) => {
    expect(validateAlighting(isian, PENUMPANG)).toMatch(/bilangan bulat/);
  });

  it('menolak 0', () => {
    expect(validateAlighting('0', PENUMPANG)).toBe('Jumlah turun minimal 1.');
  });

  it('menolak jumlah yang melebihi penumpang di bus', () => {
    expect(validateAlighting('13', PENUMPANG)).toBe(
      'Tidak boleh melebihi penumpang di bus (12 orang).',
    );
  });

  it('menerima 1 sampai jumlah penumpang', () => {
    expect(validateAlighting('1', PENUMPANG)).toBe('');
    expect(validateAlighting('12', PENUMPANG)).toBe('');
  });
});

describe('validateReport', () => {
  const ok = 'Bus D 7001 AB terlalu penuh di jam sibuk.';

  it('benar kalau kategori dikenal dan pesan cukup panjang', () => {
    for (const category of REPORT_CATEGORIES) {
      expect(validateReport({ category, message: ok })).toEqual({ category: '', message: '' });
    }
  });

  it('kategori kosong atau asing -> kunci error kategori', () => {
    expect(validateReport({ category: '', message: ok }).category).toBe('report.err.category');
    expect(validateReport({ category: 'hacker', message: ok }).category).toBe('report.err.category');
    expect(validateReport({ message: ok }).category).toBe('report.err.category');
  });

  it('pesan kosong atau hanya spasi -> wajib diisi', () => {
    expect(validateReport({ category: 'bus', message: '' }).message).toBe('report.err.messageEmpty');
    expect(validateReport({ category: 'bus', message: '    ' }).message).toBe('report.err.messageEmpty');
    expect(validateReport({ category: 'bus' }).message).toBe('report.err.messageEmpty');
  });

  it('batas panjang pesan dihitung setelah spasi pinggir dibuang', () => {
    const justShort = 'x'.repeat(REPORT_MIN_LENGTH - 1);
    expect(validateReport({ category: 'bus', message: justShort }).message).toBe('report.err.messageShort');
    expect(validateReport({ category: 'bus', message: '  ' + 'x'.repeat(REPORT_MIN_LENGTH) + '  ' }).message).toBe('');
    expect(validateReport({ category: 'bus', message: 'x'.repeat(REPORT_MAX_LENGTH) }).message).toBe('');
    expect(validateReport({ category: 'bus', message: 'x'.repeat(REPORT_MAX_LENGTH + 1) }).message).toBe(
      'report.err.messageLong',
    );
  });

  it('semua kunci error ada terjemahannya di dua bahasa', () => {
    const { STRINGS } = require('../../i18n/strings');
    const keys = ['report.err.category', 'report.err.messageEmpty', 'report.err.messageShort', 'report.err.messageLong'];
    for (const key of keys) {
      expect(STRINGS.id[key]).toBeTruthy();
      expect(STRINGS.en[key]).toBeTruthy();
    }
    for (const c of REPORT_CATEGORIES) {
      expect(STRINGS.id['report.cat.' + c]).toBeTruthy();
      expect(STRINGS.en['report.cat.' + c]).toBeTruthy();
    }
  });
});
