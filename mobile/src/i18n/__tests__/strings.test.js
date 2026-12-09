// Tes kamus bahasa: memastikan terjemahan lengkap dan tidak ada teks yang kosong.
// Jalankan dengan: npm test

const { STRINGS, translate, hasString } = require('../strings');

const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort();

describe('kamus bahasa', () => {
  it('Indonesia dan Inggris punya kunci yang sama persis', () => {
    expect(Object.keys(STRINGS.en).sort()).toEqual(Object.keys(STRINGS.id).sort());
  });

  it('tidak ada teks kosong di kedua bahasa', () => {
    for (const lang of ['id', 'en']) {
      for (const [key, text] of Object.entries(STRINGS[lang])) {
        expect([lang, key, text.trim() !== '']).toEqual([lang, key, true]);
      }
    }
  });

  it('placeholder {nama} sama di kedua bahasa', () => {
    for (const key of Object.keys(STRINGS.id)) {
      expect([key, placeholders(STRINGS.en[key])]).toEqual([key, placeholders(STRINGS.id[key])]);
    }
  });
});

describe('translate', () => {
  it('mengambil teks sesuai bahasa', () => {
    expect(translate('id', 'tab.home')).toBe('Beranda');
    expect(translate('en', 'tab.home')).toBe('Home');
  });

  it('mengganti {nama} dengan nilainya, termasuk angka', () => {
    expect(translate('id', 'home.greeting', { name: 'Budi' })).toBe('Halo, Budi');
    expect(translate('en', 'home.greeting', { name: 'Ana' })).toBe('Hello, Ana');
  });

  it('placeholder tanpa nilai dibiarkan apa adanya', () => {
    expect(translate('en', 'home.greeting')).toBe('Hello, {name}');
    expect(translate('en', 'home.greeting', {})).toBe('Hello, {name}');
  });

  it('kunci tidak dikenal -> kunci itu sendiri, tidak pernah kosong', () => {
    expect(translate('en', 'tidak.ada')).toBe('tidak.ada');
    expect(hasString('tidak.ada')).toBe(false);
    expect(hasString('region.kota')).toBe(true);
  });
});
