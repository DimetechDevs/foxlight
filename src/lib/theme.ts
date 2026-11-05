// Apple-style dark palette: true black screen, grouped secondary/tertiary backgrounds,
// one accent (system orange) reserved for interactive and selected things
export const colors = {
  bg: '#000000',
  surface: '#1C1C1E',
  surfaceAlt: '#2C2C2E',
  border: '#38383A',
  text: '#FFFFFF',
  muted: '#A1A1A8',
  fill: 'rgba(118,118,128,0.24)',
  accent: '#FF9230',
  accentSoft: 'rgba(255,146,48,0.16)',
  danger: '#FF4245',
  success: '#30D158',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 6, md: 12, lg: 16, xl: 22, pill: 999 } as const;

/** iOS text styles at the default size (Large Title down to Caption 2) */
export const font = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700' },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  title3: { fontSize: 20, lineHeight: 25, fontWeight: '600' },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 22 },
  subhead: { fontSize: 15, lineHeight: 20 },
  footnote: { fontSize: 13, lineHeight: 18 },
  caption: { fontSize: 12, lineHeight: 16 },
} as const;

/** Soft, iOS-style elevation for cards (shadow* on iOS, elevation on Android) */
export const shadow = {
  card: {
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  hero: {
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 14,
  },
} as const;
