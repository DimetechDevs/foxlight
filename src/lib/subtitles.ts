export interface Cue {
  start: number;
  end: number;
  text: string;
}

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;

function toSeconds(t: string) {
  const m = TIME.exec(t);
  if (!m) return NaN;
  const [, h, min, s, ms] = m;
  return Number(h || 0) * 3600 + Number(min) * 60 + Number(s) + Number(ms.padEnd(3, '0')) / 1000;
}

/** Parses SRT or WebVTT into cues sorted by start time. */
export function parseSubtitles(raw: string): Cue[] {
  const cues: Cue[] = [];
  const blocks = raw.replace(/\r/g, '').replace(/^﻿/, '').split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split('\n').filter(Boolean);
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i === -1) continue;
    const [a, b] = lines[i].split('-->');
    const start = toSeconds(a);
    const end = toSeconds(b);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const text = lines
      .slice(i + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '') // <i>, <b>, <c.foo>
      .replace(/\{\\[^}]*\}/g, '') // ASS-style override tags
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .trim();
    if (text) cues.push({ start, end, text });
  }
  return cues.sort((x, y) => x.start - y.start);
}

/** Text of all cues active at time t (binary search on start). */
export function cueAt(cues: Cue[], t: number): string {
  let lo = 0;
  let hi = cues.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= t) {
      idx = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const out: string[] = [];
  // Overlapping cues: walk back a few entries
  for (let k = idx; k >= 0 && k > idx - 5; k--) {
    if (cues[k].end > t) out.unshift(cues[k].text);
  }
  return out.join('\n');
}

/** Picks a sensible default subtitle: preferred language, avoiding "Forced"/"SDH" variants. */
export function pickDefaultSubtitle<T extends { label: string; isDefault: boolean }>(subs: T[], lang: string): number {
  if (!subs.length) return -1;
  const l = lang.toLowerCase();
  const plain = subs.findIndex((s) => s.label.toLowerCase().startsWith(l) && !/forced|sdh|signs/i.test(s.label));
  if (plain !== -1) return plain;
  const any = subs.findIndex((s) => s.label.toLowerCase().startsWith(l));
  if (any !== -1) return any;
  const def = subs.findIndex((s) => s.isDefault);
  return def !== -1 ? def : 0;
}

export function formatTime(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}
