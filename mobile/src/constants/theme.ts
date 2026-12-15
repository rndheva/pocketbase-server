import '@/global.css';

import { Platform } from 'react-native';

export const Brand = {
  charcoal: '#24272B',
  mustard: '#E5A817',
  gold: '#F3C64E',
  warmWhite: '#F7F3E9',
  grey: '#74766F',
  goldText: '#805707',
} as const;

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
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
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

export const BottomTabInset = Platform.select({ ios: 80, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
