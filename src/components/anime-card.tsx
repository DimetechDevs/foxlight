import { Image } from 'expo-image';
import { router } from 'expo-router';
import { FlatList, Platform, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { Media, titleOf } from '@/lib/api';
import { LEAN_SHELF } from '@/lib/memory';
import { colors, radius, shadow, space } from '@/lib/theme';

export function AnimeCard({ item, width = 128 }: { item: Media; width?: number }) {
  const title = titleOf(item.title);
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/anime/[id]', params: { id: String(item.id) } })}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={{ width }}>
      <View style={[styles.frame, { width, height: width * 1.45 }]}>
        <Image
          source={item.coverImage.extraLarge || item.coverImage.large}
          // Exact size reserved up front; AniList's dominant cover color stands in until the image loads
          style={[StyleSheet.absoluteFill, { backgroundColor: item.coverImage.color || colors.surfaceAlt }]}
          contentFit="cover"
          transition={200}
        />
        {item.averageScore ? (
          <View style={styles.score}>
            <Icon name="star" size={11} color={colors.accent} />
            <Text style={styles.scoreText}>{(item.averageScore / 10).toFixed(1)}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      <Text style={styles.meta} numberOfLines={1}>
        {[item.format, item.seasonYear, item.episodes ? `${item.episodes} eps` : null].filter(Boolean).join(' · ')}
      </Text>
    </PressableScale>
  );
}

export function Shelf({ items }: { items: Media[] }) {
  return (
    <FlatList
      horizontal
      data={items}
      keyExtractor={(m) => String(m.id)}
      renderItem={({ item }) => <AnimeCard item={item} />}
      {...LEAN_SHELF}
      // Room below for the card shadows
      contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md, paddingBottom: space.sm }}
      showsHorizontalScrollIndicator={false}
    />
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
    ...shadow.card,
    ...(Platform.OS === 'ios' ? { borderCurve: 'continuous' as const } : null),
  },
  score: {
    position: 'absolute',
    top: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(10,10,14,0.72)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  scoreText: { color: '#fff', fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  title: { color: colors.text, fontSize: 13, fontWeight: '700', marginTop: space.sm, lineHeight: 17 },
  meta: { color: colors.muted, fontSize: 11, marginTop: 2 },
});
