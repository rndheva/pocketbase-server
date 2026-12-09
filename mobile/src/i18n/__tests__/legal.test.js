// Tes halaman kebijakan privasi, syarat, dan tentang: isinya lengkap di dua bahasa.
// Jalankan dengan: npm test

const { LEGAL } = require('../legal');

describe('isi halaman hukum dan tentang', () => {
  it.each(['privacy', 'terms', 'about'])('%s ada di dua bahasa dengan jumlah bagian sama', (page) => {
    expect(LEGAL.id[page].length).toBeGreaterThan(0);
    expect(LEGAL.en[page].length).toBe(LEGAL.id[page].length);
  });

  it('tidak ada judul atau isi yang kosong, dan judul tidak kembar dalam satu halaman', () => {
    for (const lang of ['id', 'en']) {
      for (const [page, sections] of Object.entries(LEGAL[lang])) {
        const headings = sections.map((s) => s.heading);
        expect([lang, page, new Set(headings).size]).toEqual([lang, page, headings.length]);
        for (const s of sections) {
          expect([lang, page, s.heading.trim() !== '', s.body.trim() !== '']).toEqual([lang, page, true, true]);
        }
      }
    }
  });
});
