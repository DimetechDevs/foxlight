import { useQuery } from '@tanstack/react-query';

import { candidateProviders, EpisodeRow, fetchWatch } from './api';
import { isMasterPlaylist, parseMaster, qualityOf } from './hls';
import { AudioPref } from './settings';

export interface QualityOption {
  /** 1080, 720, 480, 360 ... */
  quality: number;
  /** Servers offering it, in preference order */
  providers: string[];
  /** Estimated download size in bytes, when the stream advertises its bitrate */
  estimatedBytes: number | null;
}

/** Results per server, so a probe can be reused to pick a server for a quality. */
export interface QualityProbe {
  options: QualityOption[];
  byProvider: Record<string, number[]>;
}

const PROBE_TIMEOUT = 20_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

/**
 * Asks every server that has this episode for its stream and reads the qualities it offers.
 * Servers that fail or only offer a single MP4 file are left out.
 */
export async function probeQualities(
  base: string,
  row: EpisodeRow,
  audio: AudioPref,
  durationMinutes: number | null,
): Promise<QualityProbe> {
  const providers = candidateProviders(row, audio);
  const byProvider: Record<string, number[]> = {};
  /** bits per second, keyed "provider:quality" */
  const bandwidth: Record<string, number> = {};

  await Promise.all(
    providers.map(async (provider) => {
      try {
        const watch = await withTimeout(fetchWatch(base, provider, row[audio][provider]), PROBE_TIMEOUT);
        if (!watch.isHls) return;
        const text = await withTimeout(
          fetch(watch.streamUrl).then((r) => r.text()),
          PROBE_TIMEOUT,
        );
        if (!isMasterPlaylist(text)) return; // single-quality stream: unknown height
        const { variants } = parseMaster(text, watch.streamUrl);
        const qualities = new Set<number>();
        for (const v of variants) {
          if (!v.height) continue;
          const q = qualityOf(v.height);
          qualities.add(q);
          // Keep the most realistic bitrate per quality for the size estimate
          const bps = v.averageBandwidth ?? v.bandwidth;
          if (bps > 100_000) bandwidth[`${provider}:${q}`] = Math.max(bandwidth[`${provider}:${q}`] ?? 0, bps);
        }
        if (qualities.size) byProvider[provider] = [...qualities].sort((a, b) => b - a);
      } catch {
        // unreachable server: just not listed
      }
    }),
  );

  const all = new Set(Object.values(byProvider).flat());
  const seconds = (durationMinutes || 24) * 60;
  const options = [...all]
    .sort((a, b) => b - a)
    .map((quality) => {
      const offering = providers.filter((p) => byProvider[p]?.includes(quality));
      // Estimate for the server a download will actually start with (falls back to the others)
      const bps = offering.map((p) => bandwidth[`${p}:${quality}`]).find(Boolean) ?? null;
      return { quality, providers: offering, estimatedBytes: bps ? Math.round((bps * seconds) / 8) : null };
    });

  return { options, byProvider };
}

export function useQualities(
  base: string,
  animeId: number,
  row: EpisodeRow | undefined,
  audio: AudioPref,
  durationMinutes: number | null,
  enabled = true,
) {
  return useQuery({
    queryKey: ['qualities', base, animeId, row?.number, audio],
    queryFn: () => probeQualities(base, row!, audio, durationMinutes),
    enabled: enabled && !!row,
    staleTime: 10 * 60_000,
  });
}
