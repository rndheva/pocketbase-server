/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

// Palet "Mustard & Charcoal": urban, tegas, anak muda (kesan city mobility).
export const Brand = {
  charcoal: '#24272B',
  mustard: '#E5A817',
  gold: '#F3C64E',
  warmWhite: '#F7F3E9',
  grey: '#74766F',
  goldText: '#805707', // teks/tautan bernuansa emas yang tetap terbaca di latar terang
} as const;

// Warna rute versi desain bis.in (lebih serasi dengan palet). Rute lain memakai warna dari server.
export const RouteColors: Record<string, string> = {
  A: '#557B8A',
  B: '#C65B3B',
  C: '#D99B2B',
  D: '#80608B',
};
export const routeColor = (code: string, fallback: string) => RouteColors[code] ?? fallback;

export const Colors = {
  light: {
    text: Brand.charcoal,
    background: Brand.warmWhite,
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#F8E7B7',
    textSecondary: '#5E635C',
  },
  dark: {
    text: Brand.warmWhite,
    background: '#1E2125',
    backgroundElement: Brand.charcoal,
    backgroundSelected: '#51452B',
    textSecondary: '#B4B8B0',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
