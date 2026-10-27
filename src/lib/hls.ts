// Minimal HLS playlist parsing for downloads.

export interface Variant {
  uri: string;
  bandwidth: number;
  /** AVERAGE-BANDWIDTH when present (better for size estimates than the peak) */
  averageBandwidth?: number;
  height: number;
  codecs?: string;
  audioGroup?: string;
}

export interface AudioRendition {
  uri: string;
  groupId: string;
  name: string;
  language: string;
  isDefault: boolean;
}

export interface SourceKey {
  uri: string;
  /** hex, or null to derive from the media sequence number */
  iv: string | null;
}

export interface Segment {
  uri: string;
  duration: number;
  /** HLS media sequence number (used as IV when the source key has none) */
  sequence: number;
  byteRange?: { start: number; length: number };
  key?: SourceKey;
  discontinuity: boolean;
}

export interface MediaPlaylist {
  targetDuration: number;
  segments: Segment[];
  /** fMP4 init section */
  map?: { uri: string; byteRange?: { start: number; length: number }; key?: SourceKey };
}

/** Parses `KEY=value,KEY="quoted, value"` attribute lists. */
export function parseAttributes(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) out[m[1]] = m[2].replace(/^"|"$/g, '');
  return out;
}

/** Resolves a playlist URI against the playlist's own URL. */
export function resolveUri(uri: string, base: string): string {
  return repairProxyUrl(resolveRaw(uri, base));
}

/**
 * Older Kitsune servers (before the proxy fix) turn protocol-relative segment links into
 * "https://host//other-host/seg.ts". Rebuild the real address inside the proxy URL.
 */
export function repairProxyUrl(url: string): string {
  const q = url.indexOf('?');
  if (q === -1 || !url.slice(0, q).endsWith('/api/proxy')) return url;
  const params = new URLSearchParams(url.slice(q + 1));
  const target = params.get('url');
  const broken = target ? /^(https?):\/\/[^/]+\/\/([^/].*)$/i.exec(target) : null;
  if (!broken) return url;
  params.set('url', `${broken[1]}://${broken[2]}`);
  return `${url.slice(0, q)}?${params.toString()}`;
}

function resolveRaw(uri: string, base: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(uri)) return uri;
  const origin = /^([a-z]+:\/\/[^/]+)/i.exec(base)?.[1] ?? '';
  if (uri.startsWith('//')) return `${base.split(':')[0]}:${uri}`;
  if (uri.startsWith('/')) return origin + uri;
  const dir = base.split('?')[0].replace(/[^/]*$/, '');
  return dir + uri;
}

export function isMasterPlaylist(text: string) {
  return text.includes('#EXT-X-STREAM-INF');
}

export function parseMaster(text: string, baseUrl: string) {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const variants: Variant[] = [];
  const audio: AudioRendition[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const a = parseAttributes(line.slice(18));
      const uri = lines.slice(i + 1).find((l) => l && !l.startsWith('#'));
      if (!uri) continue;
      variants.push({
        uri: resolveUri(uri, baseUrl),
        bandwidth: Number(a.BANDWIDTH) || 0,
        averageBandwidth: Number(a['AVERAGE-BANDWIDTH']) || undefined,
        height: Number(a.RESOLUTION?.split('x')[1]) || 0,
        codecs: a.CODECS,
        audioGroup: a.AUDIO,
      });
    } else if (line.startsWith('#EXT-X-MEDIA:')) {
      const a = parseAttributes(line.slice(13));
      if (a.TYPE === 'AUDIO' && a.URI) {
        audio.push({
          uri: resolveUri(a.URI, baseUrl),
          groupId: a['GROUP-ID'] ?? '',
          name: a.NAME ?? '',
          language: (a.LANGUAGE ?? '').toLowerCase(),
          isDefault: a.DEFAULT === 'YES',
        });
      }
    }
  }
  return { variants, audio };
}

/** Standard quality buckets (some encodes are 1078p, 718p, ...) */
export function qualityOf(height: number) {
  const steps = [2160, 1440, 1080, 720, 480, 360, 240];
  return steps.reduce((best, s) => (Math.abs(s - height) < Math.abs(best - height) ? s : best), steps[0]);
}

/** The variant matching a quality bucket exactly, if this stream has one. */
export function exactVariant(variants: Variant[], quality: number): Variant | undefined {
  return variants
    .filter((v) => v.height && qualityOf(v.height) === quality)
    .sort((a, b) => b.bandwidth - a.bandwidth)[0];
}

/** Highest variant at or below the target height; otherwise the smallest one above it. */
export function pickVariant(variants: Variant[], targetHeight: number): Variant | undefined {
  const score = (v: Variant) => v.height || v.bandwidth / 5000;
  const sorted = [...variants].sort((a, b) => score(a) - score(b) || a.bandwidth - b.bandwidth);
  const fits = sorted.filter((v) => !v.height || v.height <= targetHeight);
  return fits.length ? fits[fits.length - 1] : sorted[0];
}

const JAPANESE = ['ja', 'jp', 'jpn', 'native', 'japanese'];
const ENGLISH = ['en', 'eng', 'english'];

/** Audio track that matches sub (Japanese) or dub (English), within the variant's group. */
export function pickAudio(renditions: AudioRendition[], group: string | undefined, audio: 'sub' | 'dub') {
  const inGroup = renditions.filter((r) => !group || r.groupId === group);
  const wanted = audio === 'dub' ? ENGLISH : JAPANESE;
  const matches = (r: AudioRendition) =>
    wanted.some((w) => r.language === w || r.language.startsWith(`${w}-`) || r.name.toLowerCase().includes(w));
  return inGroup.find(matches) ?? inGroup.find((r) => r.isDefault) ?? inGroup[0];
}

function parseByteRange(value: string, nextOffset: number) {
  const [len, off] = value.split('@');
  const length = Number(len);
  const start = off !== undefined ? Number(off) : nextOffset;
  return { start, length };
}

export function parseMedia(text: string, baseUrl: string): MediaPlaylist {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const segments: Segment[] = [];
  let targetDuration = 10;
  let sequence = 0;
  let duration = 0;
  let key: SourceKey | undefined;
  let byteRange: Segment['byteRange'];
  let nextOffset = 0;
  let discontinuity = false;
  let map: MediaPlaylist['map'];

  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith('#EXT-X-TARGETDURATION:')) targetDuration = Number(line.slice(22)) || targetDuration;
    else if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) sequence = Number(line.slice(22)) || 0;
    else if (line.startsWith('#EXTINF:')) duration = parseFloat(line.slice(8)) || 0;
    else if (line.startsWith('#EXT-X-BYTERANGE:')) byteRange = parseByteRange(line.slice(17), nextOffset);
    else if (line === '#EXT-X-DISCONTINUITY') discontinuity = true;
    else if (line.startsWith('#EXT-X-KEY:')) {
      const a = parseAttributes(line.slice(11));
      if (a.METHOD === 'NONE') key = undefined;
      else if (a.METHOD === 'AES-128' && a.URI) key = { uri: resolveUri(a.URI, baseUrl), iv: a.IV ? a.IV.replace(/^0x/i, '') : null };
      else throw new Error(`Unsupported stream encryption (${a.METHOD})`);
    } else if (line.startsWith('#EXT-X-MAP:')) {
      const a = parseAttributes(line.slice(11));
      if (a.URI) {
        map = {
          uri: resolveUri(a.URI, baseUrl),
          byteRange: a.BYTERANGE ? parseByteRange(a.BYTERANGE, 0) : undefined,
          key,
        };
      }
    } else if (!line.startsWith('#')) {
      segments.push({ uri: resolveUri(line, baseUrl), duration, sequence, byteRange, key, discontinuity });
      if (byteRange) nextOffset = byteRange.start + byteRange.length;
      sequence++;
      duration = 0;
      byteRange = undefined;
      discontinuity = false;
    }
  }
  return { targetDuration, segments, map };
}

/** 16-byte big-endian IV from a media sequence number (HLS default when IV is omitted). */
export function sequenceIv(sequence: number) {
  return sequence.toString(16).padStart(32, '0');
}
