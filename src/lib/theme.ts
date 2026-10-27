export const colors = {
  bg: '#0E0F14',
  surface: '#181A22',
  surfaceAlt: '#232633',
  border: '#2C2F3D',
  text: '#F3F4F7',
  muted: '#9497A6',
  accent: '#FF7A45',
  accentSoft: 'rgba(255,122,69,0.16)',
  danger: '#FF5D6C',
  success: '#4ADE80',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 6, md: 10, lg: 16, xl: 24, pill: 999 } as const;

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
