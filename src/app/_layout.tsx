import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';

import { MiniPlayer } from '@/components/mini-player';
import { OfflineNotice } from '@/components/offline-notice';
import { TAB_BAR_HEIGHT } from '@/components/tab-bar';
import { ToastHost } from '@/components/toast';
import { loadSearchState } from '@/lib/browse';
import { configureDownloads, initDownloads } from '@/lib/downloads';
import { loadLibrary } from '@/lib/library';
import { installMemoryRelief } from '@/lib/memory';
import { PlaybackHost } from '@/lib/playback';
import '@/lib/query-lifecycle';
import { SettingsProvider, useSettings } from '@/lib/settings';
import { colors } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

const CACHE_AGE = 3 * 24 * 60 * 60_000;

// Pages nothing is showing are forgotten after a few minutes, so a long session doesn't keep
// every episode list, stream and search it has ever seen in memory
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 5 * 60_000, gcTime: 5 * 60_000 } },
});

// Home, search browsing and anime details are kept on the phone, so the app opens instantly
// (even offline) and refreshes in the background. Episode lists and streams are not: they
// are large and their links expire.
const CACHED_QUERIES = new Set(['list', 'spotlight', 'browse', 'info', 'genre-covers', 'tag-catalog']);
// Only queries still in memory get saved, so gcTime is also how long each stays cached.
// gcTime must outlive the persisted cache for Home's few lists, or restored data is dropped
// straight away; anime pages and searches are kept only while recently used, so the saved
// cache (and the memory it's parsed into at launch) stays small.
for (const key of ['list', 'spotlight', 'genre-covers', 'tag-catalog']) queryClient.setQueryDefaults([key], { gcTime: CACHE_AGE });
for (const key of ['browse', 'info']) queryClient.setQueryDefaults([key], { gcTime: 60 * 60_000 });
installMemoryRelief(queryClient, new Set(['list', 'spotlight', 'genre-covers', 'tag-catalog']));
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
  const reduceMotion = useReducedMotion();
  const { ready, settings } = useSettings();

  useEffect(() => {
    if (ready) Promise.all([loadLibrary(), loadSearchState()]).finally(() => SplashScreen.hideAsync());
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
    <Stack screenOptions={{
      headerShown: false,
      contentStyle: { backgroundColor: colors.bg },
      animation: reduceMotion ? 'none' : 'slide_from_right',
    }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="anime/[id]" />
      <Stack.Screen name="watch" options={{ animation: reduceMotion ? 'none' : 'fade' }} />
      <Stack.Screen name="developer" options={{ headerShown: true, title: 'Developer' }} />
      <Stack.Screen name="transfer" options={{ headerShown: true, title: 'Transfer downloads' }} />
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
          <ToastHost bottomOffset={TAB_BAR_HEIGHT} />
          <OfflineNotice />
        </ThemeProvider>
      </SettingsProvider>
    </PersistQueryClientProvider>
    </GestureHandlerRootView>
  );
}
