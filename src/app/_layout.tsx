import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as Font from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { MiniPlayer } from '@/components/mini-player';
import { playerIconFont } from '@/components/player-icon';
import { ToastHost } from '@/components/toast';
import { loadSearchState } from '@/lib/browse';
import { configureDownloads, initDownloads } from '@/lib/downloads';
import { loadLibrary } from '@/lib/library';
import { PlaybackHost } from '@/lib/playback';
import '@/lib/query-lifecycle';
import { SettingsProvider, useSettings } from '@/lib/settings';
import { colors } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

const CACHE_AGE = 3 * 24 * 60 * 60_000;

const queryClient = new QueryClient({
  // gcTime must outlive the persisted cache, or restored data is dropped straight away
  defaultOptions: { queries: { retry: 1, staleTime: 5 * 60_000, gcTime: CACHE_AGE } },
});

// Home, search browsing and anime details are kept on the phone, so the app opens instantly
// (even offline) and refreshes in the background. Episode lists and streams are not: they
// are large and their links expire.
const CACHED_QUERIES = new Set(['list', 'spotlight', 'browse', 'info', 'genre-covers']);
const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'foxlight:query-cache',
  throttleTime: 3000,
});
const persistOptions = {
  persister,
  maxAge: CACHE_AGE,
  buster: 'v1',
  dehydrateOptions: {
    shouldDehydrateQuery: (q: { state: { status: string }; queryKey: readonly unknown[] }) =>
      q.state.status === 'success' && CACHED_QUERIES.has(String(q.queryKey[0])),
  },
};

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bg,
    card: colors.bg,
    text: colors.text,
    primary: colors.accent,
    border: colors.border,
  },
};

function RootStack() {
  const { ready, settings } = useSettings();

  useEffect(() => {
    if (ready) Promise.all([loadLibrary(), loadSearchState(), Font.loadAsync(playerIconFont).catch(() => {})]).finally(() => SplashScreen.hideAsync());
  }, [ready]);

  // The download queue lives outside React; hand it the settings it needs
  useEffect(() => {
    if (!ready) return;
    configureDownloads({
      serverUrl: settings.serverUrl,
      quality: 720, // fallback for downloads queued before quality was chosen per download
      wifiOnly: settings.wifiOnly,
      connections: settings.downloadConnections,
    });
  }, [ready, settings.serverUrl, settings.wifiOnly, settings.downloadConnections]);

  useEffect(() => {
    if (ready) initDownloads();
  }, [ready]);

  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="anime/[id]" />
      <Stack.Screen name="watch" options={{ animation: 'fade' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <SettingsProvider>
        <ThemeProvider value={theme}>
          <StatusBar style="light" />
          <RootStack />
          <PlaybackHost />
          <MiniPlayer />
          <ToastHost />
        </ThemeProvider>
      </SettingsProvider>
    </PersistQueryClientProvider>
    </GestureHandlerRootView>
  );
}
