import { useQuery, useQueryClient } from '@tanstack/react-query';

import { AudioPref, useSettings } from './settings';

// ---- Types (subset of the Kitsune server responses) ----

export interface Title {
  romaji: string;
  english: string | null;
  native: string | null;
}

export interface Media {
  id: number;
  /** 18+ on AniList: may be watched (when enabled in Settings) but never downloaded */
  isAdult?: boolean;
  title: Title;
  coverImage: { large: string; extraLarge?: string; color?: string | null };
  bannerImage: string | null;
  format: string | null;
  season: string | null;
  seasonYear: number | null;
  episodes: number | null;
  duration: number | null;
  status: string;
  averageScore: number | null;
  genres: string[];
  nextAiringEpisode: { episode: number; airingAt: number; timeUntilAiring: number } | null;
}

export interface MediaFull extends Media {
  description: string | null;
  studios?: { nodes: { name: string }[] };
  relations?: { edges: { relationType: string; node: Media & { type: string } }[] };
  recommendations?: { nodes: { mediaRecommendation: Media | null }[] };
}

export interface Page<T> {
  page: number;
  hasNextPage: boolean;
  results: T[];
}

export interface ProviderEpisode {
  id: string; // e.g. "watch/anizone/185874/sub/anizone-1"
  number: number;
  title?: string;
  image?: string;
  description?: string;
  filler?: boolean;
  airDate?: string;
}

export interface EpisodeRow {
  number: number;
  title: string;
  image?: string;
  description?: string;
  filler: boolean;
  /** provider name -> episode id, per audio */
  sub: Record<string, string>;
  dub: Record<string, string>;
}

export interface EpisodesData {
  episodes: EpisodeRow[];
  providers: string[];
}

export interface Subtitle {
  label: string;
  url: string; // already proxied
  isDefault: boolean;
}

export interface WatchData {
  provider: string;
  streamUrl: string; // already proxied
  isHls: boolean;
  subtitles: Subtitle[];
  intro: { start: number; end: number };
  outro: { start: number; end: number };
}

// Server priority: anikoto is the default, the rest follow the web app's order
export const PROVIDER_ORDER = [
  'anikoto',
  'anizone',
  'reanime',
  'aniwaves',
  'animegg',
  'animenosub',
  'kaa',
  'animedunya',
  'animeonsen',
  'senshi',
  'anipm',
  'mkissa',
];

export const titleOf = (t: Title) => t.english || t.romaji || t.native || 'Untitled';

// ---- Fetch helpers ----

async function getJson<T>(base: string, path: string, timeoutMs = 60_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}${path}`, { signal: controller.signal });
    if (!res.ok) throw httpError(res);
    return (await res.json()) as T;
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('Request timed out. Is the server running?');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export function httpError(response: Response) {
  return Object.assign(new Error(`Server returned ${response.status}`), {
    code: `ERR_HTTP_${response.status}`,
    retryAfter: response.headers.get('Retry-After'),
  });
}

export function proxyUrl(base: string, url: string, referer?: string, headers?: Record<string, string>, playlistKey?: string) {
  const params = new URLSearchParams({ url });
  if (referer) params.set('referer', referer);
  if (headers && Object.keys(headers).length) params.set('headers', JSON.stringify(headers));
  if (playlistKey) params.set('playlist_key', playlistKey);
  return `${base}/api/proxy?${params.toString()}`;
}

export type ListKind = 'trending' | 'popular' | 'upcoming' | 'recent';

export const fetchList = (base: string, kind: ListKind, page = 1) =>
  getJson<Page<Media>>(base, `/api/${kind}?page=${page}&per_page=20`);

export const fetchSpotlight = (base: string) => getJson<{ results: Media[] }>(base, '/api/spotlight');

export const fetchSearch = (base: string, q: string, page = 1) =>
  getJson<Page<Media>>(base, `/api/search?q=${encodeURIComponent(q)}&page=${page}&per_page=24`);

export const fetchInfo = (base: string, id: number) => getJson<MediaFull>(base, `/api/info/${id}`);

type ProvidersMap = Record<string, { episodes?: { sub?: ProviderEpisode[]; dub?: ProviderEpisode[] } }>;

/** How long the first list waits for more servers once at least one has answered */
const FIRST_LIST_MS = 3000;

/**
 * Asks every provider separately and in parallel: the combined endpoint answers only once the
 * slowest provider has (often 20–40s on a first visit), while the main ones take 1–4s. The
 * list is returned once FIRST_LIST_MS has passed and some provider has episodes (or all have
 * answered); providers that answer later are passed to onLater as an updated list.
 */
export function fetchEpisodes(base: string, id: number, onLater?: (data: EpisodesData) => void): Promise<EpisodesData> {
  const found: ProvidersMap = {};
  let pending = PROVIDER_ORDER.length;
  let errors = 0;
  let settled = false;
  let waited = false;

  return new Promise((resolve, reject) => {
    const check = (added: boolean) => {
      if (settled) {
        if (added) onLater?.(buildEpisodes(found));
        return;
      }
      const data = buildEpisodes(found);
      if (pending === 0) {
        settled = true;
        clearTimeout(timer);
        // Every request failed: likely a server without per-provider lookups, so ask the old way
        if (errors === PROVIDER_ORDER.length) fetchAllEpisodes(base, id).then(resolve, reject);
        else resolve(data);
      } else if (waited && data.episodes.length) {
        settled = true;
        resolve(data);
      }
    };
    const timer = setTimeout(() => {
      waited = true;
      check(false);
    }, FIRST_LIST_MS);

    for (const p of PROVIDER_ORDER) {
      getJson<any>(base, `/api/episodes/${p}/${id}?map=false`, 90_000)
        .then((d) => {
          const entry = d?.providers?.[p];
          const count = (entry?.episodes?.sub?.length || 0) + (entry?.episodes?.dub?.length || 0);
          if (count) found[p] = entry;
          pending--;
          check(count > 0);
        })
        .catch(() => {
          errors++;
          pending--;
          check(false);
        });
    }
  });
}

/** The combined endpoint: every provider in one answer, as slow as the slowest of them. */
async function fetchAllEpisodes(base: string, id: number): Promise<EpisodesData> {
  const data = await getJson<any>(base, `/api/episodes/${id}`, 120_000);
  return buildEpisodes({ ...(data?.providers || {}) });
}

function buildEpisodes(providersMap: ProvidersMap): EpisodesData {

  const providers = Object.keys(providersMap)
    .filter((p) => {
      const e = providersMap[p]?.episodes;
      return (e?.sub?.length || 0) + (e?.dub?.length || 0) > 0;
    })
    .sort((a, b) => rank(a) - rank(b));

  const rows = new Map<number, EpisodeRow>();
  for (const p of providers) {
    const eps = providersMap[p].episodes!;
    for (const audio of ['sub', 'dub'] as const) {
      for (const ep of eps[audio] || []) {
        const n = Number(ep.number);
        if (!Number.isFinite(n) || n <= 0) continue;
        let row = rows.get(n);
        if (!row) {
          row = { number: n, title: '', filler: false, sub: {}, dub: {} };
          rows.set(n, row);
        }
        row[audio][p] = ep.id;
        if (!row.title && ep.title && !/^episode \d+$/i.test(ep.title)) row.title = ep.title;
        if (!row.image && ep.image) row.image = ep.image;
        if (!row.description && ep.description) row.description = ep.description;
        if (ep.filler) row.filler = true;
      }
    }
  }

  const episodes = [...rows.values()]
    .sort((a, b) => a.number - b.number)
    .map((r) => ({ ...r, title: r.title || `Episode ${r.number}` }));

  return { episodes, providers };
}

function rank(p: string) {
  const i = PROVIDER_ORDER.indexOf(p);
  return i === -1 ? 99 : i;
}

export async function fetchWatch(base: string, provider: string, episodeId: string): Promise<WatchData> {
  const data = await getJson<any>(base, `/api/${episodeId.replace(/^\//, '')}`, 90_000);
  if (data?.error) throw new Error(data.error);

  const streams: any[] = (Array.isArray(data?.streams) ? data.streams : [])
    .filter(
      (s: any) =>
        s?.url &&
        s.isActive !== false &&
        (s.type === 'hls' || s.type === 'm3u8' || s.type === 'mp4' || String(s.url).includes('.m3u8')),
    )
    .sort((a: any, b: any) => (a.priority ?? 99) - (b.priority ?? 99));

  const stream = streams[0];
  if (!stream) throw new Error('No playable stream from this server');

  const referer = stream.referer || stream.headers?.Referer || stream.headers?.referer || data?.headers?.Referer || '';

  const seen = new Set<string>();
  const subtitles: Subtitle[] = [];
  for (const s of data?.subtitles || []) {
    const file = s?.file || s?.url;
    if (!file || seen.has(file) || s?.kind === 'thumbnails') continue;
    seen.add(file);
    subtitles.push({
      label: s.label || s.lang || 'Unknown',
      url: proxyUrl(base, file, referer),
      isDefault: Boolean(s.default),
    });
  }

  return {
    provider,
    streamUrl: proxyUrl(base, stream.url, referer, stream.headers, stream.playlist_key || stream.key),
    isHls: stream.type !== 'mp4',
    subtitles,
    intro: data?.intro || { start: 0, end: 0 },
    outro: data?.outro || { start: 0, end: 0 },
  };
}

/** Provider order for an episode: preferred one first, then the rest that have this audio. */
export function candidateProviders(row: EpisodeRow, audio: AudioPref, preferred?: string) {
  const available = Object.keys(row[audio]).sort((a, b) => rank(a) - rank(b));
  if (preferred && available.includes(preferred)) {
    return [preferred, ...available.filter((p) => p !== preferred)];
  }
  return available;
}

export async function checkServer(base: string) {
  return getJson<{ ok: boolean; version?: string }>(base, '/api/health', 8_000);
}

// ---- React Query hooks ----

export function useServer() {
  return useSettings().settings.serverUrl;
}

export function useList(kind: ListKind) {
  const base = useServer();
  return useQuery({ queryKey: ['list', base, kind], queryFn: () => fetchList(base, kind) });
}

export function useSpotlight() {
  const base = useServer();
  return useQuery({ queryKey: ['spotlight', base], queryFn: () => fetchSpotlight(base) });
}

export function useSearch(q: string) {
  const base = useServer();
  return useQuery({
    queryKey: ['search', base, q],
    queryFn: () => fetchSearch(base, q),
    enabled: q.trim().length > 1,
  });
}

export function useInfo(id: number) {
  const base = useServer();
  return useQuery({ queryKey: ['info', base, id], queryFn: () => fetchInfo(base, id), enabled: id > 0 });
}

export function useEpisodes(id: number) {
  const base = useServer();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ['episodes', base, id],
    // Servers that answer after the first list add their episodes to it
    queryFn: () => fetchEpisodes(base, id, (data) => queryClient.setQueryData(['episodes', base, id], data)),
    enabled: id > 0,
    staleTime: 10 * 60_000,
  });
}
