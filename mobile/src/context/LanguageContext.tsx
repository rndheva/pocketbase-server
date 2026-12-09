// Menyimpan bahasa yang dipilih (Indonesia / Inggris) supaya semua layar ikut berganti.
// Disimpan di memori saja: kembali ke Indonesia kalau aplikasi ditutup.

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import { hasString, translate, type Lang, type StringKey } from '@/i18n/strings';

type LanguageValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  // Teks sesuai bahasa terpilih; {nama} diganti nilai dari vars.
  t: (key: StringKey, vars?: Record<string, string | number>) => string;
  // Untuk kunci yang dibentuk saat berjalan (mis. wilayah dari server). Kalau tidak ada
  // terjemahannya, hasilnya fallback apa adanya.
  tOr: (key: string, fallback: string) => string;
};

const LanguageContext = createContext<LanguageValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>('id');

  const value = useMemo<LanguageValue>(
    () => ({
      lang,
      setLang,
      t: (key, vars) => translate(lang, key, vars),
      tOr: (key, fallback) => (hasString(key) ? translate(lang, key) : fallback),
    }),
    [lang],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage harus dipakai di dalam LanguageProvider');
  return ctx;
}
