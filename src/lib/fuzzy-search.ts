import type { Media, Page } from './api';
import { browse, filterVariables, MEDIA_FIELDS, RESULTS_PAGE } from './browse';
import type { BrowseFilters } from './browse';

// Forgiving title search: "fad" finds "Fade to Black", "frierne" finds "Frieren".
// AniList's own search only matches whole words, so Kitsu's fuzzy text search is asked too;
// its hits are looked up on AniList (same posters/details as everywhere else) and everything
// is re-ranked by how closely the titles match what was typed.

const ANILIST = 'https://graphql.anilist.co';
const KITSU = 'https://kitsu.io/api/edge/anime';
const MIN_SCORE = 0.45; // below this a hit is noise (e.g. matched only the synopsis)

type ScoredMedia = Media & { synonyms?: string[]; popularity?: number };

export async function fuzzySearch(filters: BrowseFilters): Promise<Page<Media>> {
  const query = filters.search!.trim();
  const [direct, ids] = await Promise.all([
    browse(filters, 1, RESULTS_PAGE).catch(() => null),
    kitsuIds(query).catch(() => null),
  ]);

  const extra = ids && (ids.anilist.length || ids.mal.length) ? await lookup(ids, filters).catch(() => []) : [];
  if (!direct && !extra.length) throw new Error('Search is unavailable right now');

  // AniList's own hits matched a title or synonym, so they always count; Kitsu's extras can
  // come from the synopsis, so only well-matching ones are kept
  const directIds = new Set((direct?.results ?? []).map((m) => m.id));
  const byId = new Map<number, ScoredMedia>();
  for (const m of [...(direct?.results ?? []), ...extra] as ScoredMedia[]) byId.set(m.id, m);

  const q = normalize(query);
  const ranked = [...byId.values()]
    .map((m) => ({ m, score: bestScore(m, q) }))
    .filter((r) => directIds.has(r.m.id) || r.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score || (b.m.popularity ?? 0) - (a.m.popularity ?? 0))
    .map((r) => r.m);

  // More pages continue AniList's search where the direct page left off
  return { page: 1, hasNextPage: !!direct?.hasNextPage, results: ranked };
}

/** Kitsu full-text search → AniList ids (or MAL ids when Kitsu has no AniList mapping). */
async function kitsuIds(query: string) {
  const params = [
    `filter[text]=${encodeURIComponent(query)}`,
    'page[limit]=20',
    'fields[anime]=mappings',
    'include=mappings',
    'fields[mappings]=externalSite,externalId',
  ].join('&');
  const res = await fetch(`${KITSU}?${params}`, { headers: { Accept: 'application/vnd.api+json' } });
  if (!res.ok) throw new Error(`Kitsu ${res.status}`);
  const json = await res.json();
  const mappings = new Map<string, { externalSite: string; externalId: string }>(
    (json.included ?? []).map((m: any) => [m.id, m.attributes]),
  );
  const anilist: number[] = [];
  const mal: number[] = [];
  for (const anime of json.data ?? []) {
    const maps = (anime.relationships?.mappings?.data ?? []).map((r: any) => mappings.get(r.id)).filter(Boolean);
    const al = maps.find((m: any) => m.externalSite === 'anilist/anime');
    const ma = maps.find((m: any) => m.externalSite === 'myanimelist/anime');
    if (al && Number(al.externalId)) anilist.push(Number(al.externalId));
    else if (ma && Number(ma.externalId)) mal.push(Number(ma.externalId));
  }
  return { anilist, mal };
}

/** One AniList request for both id lists, keeping the genre/year filters. */
async function lookup(ids: { anilist: number[]; mal: number[] }, filters: BrowseFilters): Promise<Media[]> {
  const query = `
query ($ids: [Int], $mal: [Int], $genres: [String], $tags: [String], $year: Int, $adult: Boolean) {
  a: Page(perPage: 50) { media(type: ANIME, isAdult: $adult, id_in: $ids, genre_in: $genres, tag_in: $tags, seasonYear: $year) {${MEDIA_FIELDS}
  } }
  b: Page(perPage: 50) { media(type: ANIME, isAdult: $adult, idMal_in: $mal, genre_in: $genres, tag_in: $tags, seasonYear: $year) {${MEDIA_FIELDS}
  } }
}`;
  const res = await fetch(ANILIST, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      query,
      variables: {
        ids: ids.anilist.length ? ids.anilist : [0],
        mal: ids.mal.length ? ids.mal : [0],
        ...filterVariables(filters),
      },
    }),
  });
  if (!res.ok) throw new Error(`AniList ${res.status}`);
  const json = await res.json();
  return [...(json?.data?.a?.media ?? []), ...(json?.data?.b?.media ?? [])];
}

// ---------- scoring ----------

export function normalize(s: string) {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9぀-ヿ一-鿿]+/g, ' ')
    .trim();
}

function bestScore(m: ScoredMedia, q: string) {
  const titles = [m.title.english, m.title.romaji, m.title.native, ...(m.synonyms ?? [])].filter(Boolean) as string[];
  return Math.max(0, ...titles.map((t) => titleScore(normalize(t), q)));
}

/** 0–1: how well one title matches the query (contains > word prefix > near spelling). */
export function titleScore(title: string, q: string): number {
  if (!title || !q) return 0;
  if (title === q) return 1;
  const words = title.split(' ');
  if (title.includes(q)) {
    // Starting at a word boundary reads as a better match than mid-word
    const atWord = title.startsWith(q) || title.includes(` ${q}`);
    return atWord ? 0.95 : 0.85;
  }
  // Every typed word must find a close word in the title
  const parts = q.split(' ').filter(Boolean);
  let total = 0;
  for (const part of parts) {
    let best = 0;
    for (const w of words) {
      if (w.startsWith(part)) best = Math.max(best, 0.9);
      else if (part.length >= 3) best = Math.max(best, similarity(part, w.slice(0, Math.max(part.length, w.length))));
    }
    total += best;
  }
  return (total / parts.length) * 0.8;
}

/** 1 − normalised Levenshtein distance. */
function similarity(a: string, b: string) {
  if (a === b) return 1;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}
