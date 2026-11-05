import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';

export type AudioPref = 'sub' | 'dub';

export interface Settings {
  serverUrl: string;
  audio: AudioPref;
  autoSkip: boolean;
  autoNext: boolean;
  subtitleLang: string;
  /** Preferred streaming quality (720 = 720p); null = automatic */
  streamQuality: number | null;
  wifiOnly: boolean;
  /** Pieces downloaded in parallel per episode */
  downloadConnections: number;
  /** After a downloaded episode is watched: download the next one, remove the watched one */
  smartDownloads: boolean;
  /** Hidden menu in Settings, revealed by tapping Version seven times */
  hiddenUnlocked: boolean;
  /** Include 18+ anime in search and browse (they can be watched, never downloaded) */
  showAdult: boolean;
}

export const SERVER_PRESETS = [
  // `private`: the address is masked on screen
  { label: 'Server 1', url: 'https://kitsunee.moe', private: true },
  { label: 'Home PC', url: 'http://192.168.1.214:3000', private: false },
] as const;

const DEFAULTS: Settings = {
  serverUrl: SERVER_PRESETS[0].url,
  audio: 'sub',
  autoSkip: true,
  autoNext: true,
  subtitleLang: 'English',
  streamQuality: null,
  wifiOnly: true,
  downloadConnections: 6,
  smartDownloads: false,
  hiddenUnlocked: false,
  showAdult: false,
};

const KEY = 'kitsune:settings';

interface SettingsContextValue {
  settings: Settings;
  ready: boolean;
  update: (patch: Partial<Settings>) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) setSettings({ ...DEFAULTS, ...JSON.parse(raw) });
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  return (
    <SettingsContext.Provider value={{ settings, ready, update }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}

export function normalizeServerUrl(url: string) {
  let u = url.trim().replace(/\/+$/, '');
  if (u && !/^https?:\/\//i.test(u)) u = `http://${u}`;
  return u;
}
