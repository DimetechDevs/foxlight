import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { MiniPlayer } from '@/components/mini-player';
import { ToastHost } from '@/components/toast';
import { loadSearchState } from '@/lib/browse';
import { configureDownloads, initDownloads } from '@/lib/downloads';
import { loadLibrary } from '@/lib/library';
import { PlaybackHost } from '@/lib/playback';
import '@/lib/query-lifecycle';
import { SettingsProvider, useSettings } from '@/lib/settings';
import { colors } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 5 * 60_000 } },
});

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
    <QueryClientProvider client={queryClient}>
      <SettingsProvider>
        <ThemeProvider value={theme}>
          <StatusBar style="light" />
          <RootStack />
          <PlaybackHost />
          <MiniPlayer />
          <ToastHost />
        </ThemeProvider>
      </SettingsProvider>
    </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
