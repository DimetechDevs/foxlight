import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

// Local-only watch history and bookmarks, persisted with AsyncStorage.

export interface HistoryEntry {
  animeId: number;
  title: string;
  cover: string;
  episode: number;
  audio: 'sub' | 'dub';
  provider?: string;
  position: number; // seconds
  duration: number; // seconds
  updatedAt: number;
}

export interface BookmarkEntry {
  animeId: number;
  title: string;
  cover: string;
  addedAt: number;
}

interface LibraryState {
  history: Record<number, HistoryEntry>;
  /** per anime: episode number -> last position (to resume any episode) */
  progress: Record<number, Record<number, { position: number; duration: number }>>;
  bookmarks: Record<number, BookmarkEntry>;
}

const KEY = 'kitsune:library';
let state: LibraryState = { history: {}, progress: {}, bookmarks: {} };
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function emit(next: LibraryState) {
  state = next;
  listeners.forEach((l) => l());
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  }, 500);
}

export async function loadLibrary() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      state = { history: {}, progress: {}, bookmarks: {}, ...JSON.parse(raw) };
      listeners.forEach((l) => l());
    }
  } catch {}
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useLibrary<T>(select: (s: LibraryState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}

export function getProgress(animeId: number, episode: number) {
  return state.progress[animeId]?.[episode];
}

export function saveProgress(entry: Omit<HistoryEntry, 'updatedAt'>) {
  emit({
    ...state,
    history: { ...state.history, [entry.animeId]: { ...entry, updatedAt: Date.now() } },
    progress: {
      ...state.progress,
      [entry.animeId]: {
        ...state.progress[entry.animeId],
        [entry.episode]: { position: entry.position, duration: entry.duration },
      },
    },
  });
}

/** Removes one anime from history. Returns a function that restores it (for Undo). */
export function removeHistory(animeId: number) {
  const { [animeId]: removedEntry, ...history } = state.history;
  const { [animeId]: removedProgress, ...progress } = state.progress;
  emit({ ...state, history, progress });
  return () => {
    emit({
      ...state,
      history: { ...state.history, [animeId]: removedEntry },
      progress: { ...state.progress, ...(removedProgress ? { [animeId]: removedProgress } : {}) },
    });
  };
}

/** Clears all history. Returns a function that restores it (for Undo). */
export function clearHistory() {
  const before = { history: state.history, progress: state.progress };
  emit({ ...state, history: {}, progress: {} });
  return () => {
    emit({
      ...state,
      history: { ...before.history, ...state.history },
      progress: { ...before.progress, ...state.progress },
    });
  };
}

export function toggleBookmark(entry: Omit<BookmarkEntry, 'addedAt'>) {
  const bookmarks = { ...state.bookmarks };
  if (bookmarks[entry.animeId]) delete bookmarks[entry.animeId];
  else bookmarks[entry.animeId] = { ...entry, addedAt: Date.now() };
  emit({ ...state, bookmarks });
}
