import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ComponentProps } from 'react';

type Glyph = ComponentProps<typeof MaterialIcons>['name'];

// Player controls use Google's Material icons (the set YouTube and Android's own players
// use): solid media glyphs with a dedicated replay-10 / forward-10, so the controls read
// at a glance over video. The rest of the app keeps Phosphor (see icon.tsx).
const GLYPHS = {
  play: 'play-arrow',
  pause: 'pause',
  'skip-next': 'skip-next',
  'skip-previous': 'skip-previous',
  'rewind-10': 'replay-10',
  'forward-10': 'forward-10',
  rewind: 'fast-rewind',
  'fast-forward': 'fast-forward',
  minimize: 'keyboard-arrow-down',
  pip: 'picture-in-picture-alt',
  'subtitles-on': 'closed-caption',
  'subtitles-off': 'closed-caption-off',
  episodes: 'playlist-play',
  lock: 'lock',
  unlock: 'lock-open',
  fill: 'fullscreen',
  fit: 'fullscreen-exit',
  settings: 'settings',
  check: 'check',
  error: 'error-outline',
  expand: 'open-in-full',
  close: 'close',
  resize: 'aspect-ratio',
  'brightness-low': 'brightness-low',
  'brightness-medium': 'brightness-medium',
  'brightness-high': 'brightness-high',
  'volume-off': 'volume-off',
  'volume-down': 'volume-down',
  'volume-up': 'volume-up',
} satisfies Record<string, Glyph>;

export type PlayerIconName = keyof typeof GLYPHS;

/** Glyphs the root layout preloads, so player controls never draw blank on first open */
export const playerIconFont = MaterialIcons.font;

export function PlayerIcon({ name, size = 24, color = '#fff' }: { name: PlayerIconName; size?: number; color?: string }) {
  return <MaterialIcons name={GLYPHS[name]} size={size} color={color} />;
}
