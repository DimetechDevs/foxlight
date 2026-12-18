import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { HistoryEntry, useLibrary } from '@/lib/library';
import { LEAN_SHELF } from '@/lib/memory';
import { colors, radius, shadow, space } from '@/lib/theme';

export function openEpisode(e: Pick<HistoryEntry, 'animeId' | 'episode' | 'audio' | 'provider'>) {
  router.push({
    pathname: '/watch',
    params: {
      id: String(e.animeId),
      ep: String(e.episode),
      audio: e.audio,
      ...(e.provider ? { provider: e.provider } : {}),
    },
  });
}

export function useRecentHistory() {
  const history = useLibrary((s) => s.history);
  return useMemo(() => Object.values(history).sort((a, b) => b.updatedAt - a.updatedAt), [history]);
}

export function ContinueCard({ entry, width = 220 }: { entry: HistoryEntry; width?: number }) {
  const pct = entry.duration > 0 ? Math.max(0, Math.min(1, entry.position / entry.duration)) : 0;
  return (
    <PressableScale
      onPress={() => openEpisode(entry)}
      accessibilityRole="button"
      accessibilityLabel={`Continue ${entry.title}, episode ${entry.episode}, ${entry.audio}${entry.duration > 0 ? `, ${Math.round(pct * 100)} percent watched` : ''}`}
      style={{ width }}>
      <View style={[styles.frame, { width, height: width * 0.56 }]}>
        <Image source={entry.cover} style={StyleSheet.absoluteFill} contentFit="cover" />
        <View style={styles.play}>
          <Icon name="play" size={18} color="#111" />
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${pct * 100}%` }]} />
        </View>
      </View>
      <Text style={styles.title} numberOfLines={1}>
        {entry.title}
      </Text>
      <Text style={styles.meta}>
        Episode {entry.episode} · {entry.audio.toUpperCase()}
      </Text>
    </PressableScale>
  );
}

export function ContinueShelf({ items }: { items: HistoryEntry[] }) {
  return (
    <FlatList
      horizontal
      data={items}
      keyExtractor={(e) => String(e.animeId)}
      renderItem={({ item }) => <ContinueCard entry={item} />}
      {...LEAN_SHELF}
      contentContainerStyle={{ paddingHorizontal: space.lg + space.xs, gap: space.md, paddingBottom: space.sm }}
      showsHorizontalScrollIndicator={false}
    />
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surfaceAlt, ...shadow.card },
  play: {
    position: 'absolute',
    right: 8,
    bottom: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderBottomLeftRadius: radius.md,
    borderBottomRightRadius: radius.md,
    overflow: 'hidden',
  },
  fill: { height: 4, backgroundColor: colors.accent },
  title: { color: colors.text, fontSize: 15, lineHeight: 20, fontWeight: '600', marginTop: space.sm },
  meta: { color: colors.muted, fontSize: 12, lineHeight: 16, marginTop: 2 },
});
