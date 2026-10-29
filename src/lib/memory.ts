import type { QueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import Vault from '../../modules/kitsune-vault';

/**
 * Gives memory back when Android asks (or the app goes to the background): decoded images
 * are dropped from memory (they stay on disk), and cached pages nothing is showing are
 * forgotten. Pages in `keep` survive mild pressure, so Home still opens instantly.
 */
export function installMemoryRelief(queryClient: QueryClient, keep: ReadonlySet<string>) {
  const relieve = (critical: boolean) => {
    const cache = queryClient.getQueryCache();
    for (const query of cache.getAll()) {
      if (query.getObserversCount() > 0) continue;
      if (!critical && keep.has(String(query.queryKey[0]))) continue;
      cache.remove(query);
    }
    releaseImages(true);
  };

  const pressure = Vault.addListener('onMemoryPressure', ({ critical }) => relieve(critical));
  const warning = AppState.addEventListener('memoryWarning', () => relieve(true));
  const state = AppState.addEventListener('change', (s) => {
    if (s === 'background') releaseImages(true);
  });
  return () => {
    pressure.remove();
    warning.remove();
    state.remove();
  };
}

let releaseTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Frees the memory of images that are no longer on screen. `clearCache` also drops decoded
 * images kept for quick reuse (they reload from disk). Bursts of calls collapse into one.
 */
export function releaseImages(clearCache = false) {
  if (releaseTimer) clearTimeout(releaseTimer);
  releaseTimer = setTimeout(async () => {
    releaseTimer = null;
    if (clearCache) await Image.clearMemoryCache().catch(() => {});
    Vault.collectGarbage().catch(() => {});
  }, 500);
}

/**
 * For tab screens, which stay mounted for the whole session: true while the tab is open and
 * for `graceMs` after leaving it. Screens drop their image-heavy content once it turns false,
 * so quick tab hopping stays instant but a tab you left behind doesn't hold its covers forever.
 */
export function useKeepAlive(graceMs = 20_000) {
  const focused = useIsFocused();
  const [expired, setExpired] = useState(false);
  const [wasFocused, setWasFocused] = useState(focused);
  if (focused !== wasFocused) {
    setWasFocused(focused);
    if (focused) setExpired(false);
  }

  useEffect(() => {
    if (focused) return;
    const timer = setTimeout(() => {
      setExpired(true);
      // After the screen has let go of its images
      setTimeout(() => releaseImages(), 1000);
    }, graceMs);
    return () => clearTimeout(timer);
  }, [focused, graceMs]);

  return focused || !expired;
}

/** FlatList settings that keep only about a screen's worth of rows mounted on each side */
export const LEAN_LIST = {
  initialNumToRender: 6,
  maxToRenderPerBatch: 6,
  windowSize: 5,
  removeClippedSubviews: true,
} as const;

/** The same for horizontal shelves, where items are narrow and a screen holds only 3–4 */
export const LEAN_SHELF = {
  initialNumToRender: 4,
  maxToRenderPerBatch: 4,
  windowSize: 3,
  removeClippedSubviews: true,
} as const;
