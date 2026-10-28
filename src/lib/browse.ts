import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

import { Media, Page } from './api';
import { fuzzySearch } from './fuzzy-search';

// Discovery straight from AniList's public API: genre + year filters work with any
// Kitsune server (older ones can't filter by year).

const ANILIST = 'https://graphql.anilist.co';

export const GENRES = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Horror',
  'Mecha',
  'Music',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Sports',
  'Supernatural',
  'Thriller',
] as const;

const THIS_YEAR = new Date().getFullYear();
export const YEARS = Array.from({ length: THIS_YEAR - 1999 }, (_, i) => THIS_YEAR - i);

/** Media fields used by every AniList list query (search, browse, fuzzy search) */
export const MEDIA_FIELDS = `
      id
      title { romaji english native }
      synonyms
      popularity
      coverImage { large extraLarge color }
      bannerImage
      format
      season
      seasonYear
      episodes
      duration
      status
      averageScore
      genres
      nextAiringEpisode { episode airingAt timeUntilAiring }`;

const QUERY = `
query ($page: Int, $perPage: Int, $search: String, $genres: [String], $year: Int, $sort: [MediaSort]) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { hasNextPage }
    media(type: ANIME, isAdult: false, search: $search, genre_in: $genres, seasonYear: $year, sort: $sort) {${MEDIA_FIELDS}
    }
  }
}`;

export interface BrowseFilters {
  search?: string;
  genre?: string;
  year?: number;
}

export async function browse(filters: BrowseFilters, page = 1, perPage = 24): Promise<Page<Media>> {
  const res = await fetch(ANILIST, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      query: QUERY,
      variables: {
        page,
        perPage,
        search: filters.search || undefined,
        genres: filters.genre ? [filters.genre] : undefined,
        year: filters.year || undefined,
        sort: filters.search ? ['SEARCH_MATCH', 'POPULARITY_DESC'] : ['POPULARITY_DESC'],
      },
    }),
  });
  if (!res.ok) throw new Error(res.status === 429 ? 'AniList is busy, try again in a minute' : `AniList returned ${res.status}`);
  const json = await res.json();
  const p = json?.data?.Page;
  return { page, hasNextPage: !!p?.pageInfo?.hasNextPage, results: p?.media ?? [] };
}

export function useBrowse(filters: BrowseFilters, enabled = true) {
  return useQuery({
    queryKey: ['browse', filters.search ?? '', filters.genre ?? '', filters.year ?? 0],
    // Typed text goes through the forgiving search (partial words, typos); browsing doesn't
    queryFn: () => (filters.search ? fuzzySearch(filters) : browse(filters)),
    enabled,
    staleTime: 30 * 60_000,
  });
}

export interface GenreCover {
  /** Wide artwork when the anime has a banner, else its poster */
  image: string;
  title: string;
}

/**
 * Artwork for the genre tiles: one AniList request asks for the most popular anime of every
 * genre at once. Each genre gets a different anime, so the same show isn't on several tiles.
 */
async function fetchGenreCovers(): Promise<Record<string, GenreCover>> {
  const alias = (g: string) => `g${GENRES.indexOf(g as (typeof GENRES)[number])}`;
  const query = `query {${GENRES.map(
    (g) =>
      `
  ${alias(g)}: Page(perPage: 6) { media(type: ANIME, isAdult: false, genre_in: [${JSON.stringify(g)}], sort: POPULARITY_DESC) { id bannerImage coverImage { extraLarge } title { romaji english } } }`,
  ).join('')}
}`;
  const res = await fetch(ANILIST, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`AniList returned ${res.status}`);
  const json = await res.json();
  const used = new Set<number>();
  const covers: Record<string, GenreCover> = {};
  for (const g of GENRES) {
    const list: any[] = json?.data?.[alias(g)]?.media ?? [];
    const pick = list.find((m) => !used.has(m.id) && m.bannerImage) ?? list.find((m) => !used.has(m.id)) ?? list[0];
    if (!pick) continue;
    used.add(pick.id);
    covers[g] = { image: pick.bannerImage || pick.coverImage?.extraLarge, title: pick.title?.english || pick.title?.romaji };
  }
  return covers;
}

export function useGenreCovers() {
  // Kept for a day (and saved for offline use): which shows are most popular barely changes
  return useQuery({ queryKey: ['genre-covers'], queryFn: fetchGenreCovers, staleTime: 24 * 60 * 60_000 });
}

// ---------- search history & taste (local only) ----------

interface SearchState {
  recent: string[];
  /** How often each genre appears in anime the user opened */
  genres: Record<string, number>;
}

const KEY = 'foxlight:search';
const MAX_RECENT = 12;
let state: SearchState = { recent: [], genres: {} };
const listeners = new Set<() => void>();

function emit(next: SearchState) {
  state = next;
  listeners.forEach((l) => l());
  AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
}

export async function loadSearchState() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      state = { recent: [], genres: {}, ...JSON.parse(raw) };
      listeners.forEach((l) => l());
    }
  } catch {}
}

export function useSearchState<T>(select: (s: SearchState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => select(state),
  );
}

export function addRecentSearch(query: string) {
  const q = query.trim();
  if (q.length < 2) return;
  const recent = [q, ...state.recent.filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(0, MAX_RECENT);
  emit({ ...state, recent });
}

/** Returns a function that restores it (for Undo). */
export function removeRecentSearch(query: string) {
  const before = state.recent;
  emit({ ...state, recent: state.recent.filter((r) => r !== query) });
  return () => emit({ ...state, recent: before });
}

/** Returns a function that restores them (for Undo). */
export function clearRecentSearches() {
  const before = state.recent;
  emit({ ...state, recent: [] });
  return () => emit({ ...state, recent: before });
}

/** Called when an anime page opens, to learn which genres the user likes. */
export function recordGenres(genres: string[]) {
  if (!genres.length) return;
  const counts = { ...state.genres };
  for (const g of genres) counts[g] = (counts[g] ?? 0) + 1;
  emit({ ...state, genres: counts });
}

export function topGenre(counts: Record<string, number>): string | null {
  const known = Object.entries(counts).filter(([g]) => (GENRES as readonly string[]).includes(g));
  if (!known.length) return null;
  return known.sort((a, b) => b[1] - a[1])[0][0];
}
