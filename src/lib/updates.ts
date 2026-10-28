import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';

/** The download page; scripts/publish-site.ps1 writes version.json next to it */
export const UPDATE_SITE = 'https://foxlight.22web.org';

export const installedVersion = Constants.expoConfig?.version ?? '0.0.0';

export interface LatestRelease {
  version: string;
  bytes?: number;
  published?: string;
}

const DISMISSED_KEY = 'foxlight:update-dismissed';

/** Compares dotted versions numerically: 1.0.10 is newer than 1.0.9 */
export function isNewer(candidate: string, current: string) {
  const a = candidate.split('.').map((n) => parseInt(n, 10) || 0);
  const b = current.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

async function fetchLatestFrom(site: string): Promise<LatestRelease> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(`${site}/version.json?t=${Date.now()}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) throw new Error(`Update site returned ${res.status}`);
    // Some free hosts answer non-browser requests with an HTML challenge page instead of the file
    const text = await res.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('Update site did not return version info');
    }
    const version = (data as LatestRelease)?.version;
    if (typeof version !== 'string' || !/^\d+(\.\d+)*$/.test(version)) throw new Error('Update site returned a bad version');
    return data as LatestRelease;
  } finally {
    clearTimeout(timer);
  }
}

/** Free hosts don't always have HTTPS set up, so fall back to plain HTTP for the version check */
async function fetchLatest(): Promise<LatestRelease> {
  try {
    return await fetchLatestFrom(UPDATE_SITE);
  } catch (e) {
    if (!UPDATE_SITE.startsWith('https://')) throw e;
    return fetchLatestFrom(UPDATE_SITE.replace('https://', 'http://'));
  }
}

/** Checks the download page for a newer build: on launch, then at most every few hours */
export function useUpdateCheck() {
  const query = useQuery({
    queryKey: ['app-update'],
    queryFn: fetchLatest,
    staleTime: 6 * 60 * 60 * 1000,
    retry: 1,
  });
  const latest = query.data?.version;
  return {
    ...query,
    latest,
    available: latest ? isNewer(latest, installedVersion) : false,
  };
}

/** The version whose banner was closed, so it isn't shown again until a newer one appears */
export function useDismissedUpdate() {
  const [dismissed, setDismissed] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    AsyncStorage.getItem(DISMISSED_KEY)
      .then(setDismissed)
      .catch(() => setDismissed(null));
  }, []);
  const dismiss = useCallback((version: string) => {
    setDismissed(version);
    AsyncStorage.setItem(DISMISSED_KEY, version).catch(() => {});
  }, []);
  return { dismissed, dismiss };
}

export function openUpdateSite() {
  return Linking.openURL(UPDATE_SITE);
}
