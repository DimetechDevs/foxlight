import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { FlatList, Platform, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { Media, titleOf } from '@/lib/api';
import { LEAN_SHELF } from '@/lib/memory';
import { colors, radius, shadow, space } from '@/lib/theme';

export function AnimeCard({ item, width = 128, onOpen }: { item: Media; width?: number; onOpen?: () => void }) {
  const title = titleOf(item.title);
  return (
    <PressableScale
      onPress={() => {
        onOpen?.();
        router.push({ pathname: '/anime/[id]', params: { id: String(item.id) } });
      }}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={{ width }}>
      <View style={[styles.frame, { width, height: width * 1.5 }]}>
        <Image
          source={item.coverImage.extraLarge || item.coverImage.large}
          // Exact size reserved up front; AniList's dominant cover color stands in until the image loads
          style={[StyleSheet.absoluteFill, { backgroundColor: item.coverImage.color || colors.surfaceAlt }]}
          contentFit="cover"
          transition={200}
        />
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.6)']} locations={[0.6, 1]} style={StyleSheet.absoluteFill} />
        {item.format ? (
          <View style={[styles.badge, styles.format]}>
            {item.status === 'RELEASING' && <View style={styles.airingDot} />}
            <Text style={styles.badgeText} numberOfLines={1}>{item.format.replaceAll('_', ' ')}</Text>
          </View>
        ) : null}
        {item.averageScore ? (
          <View style={[styles.badge, styles.score]}>
            <Icon name="star" size={11} color={colors.accent} />
            <Text style={styles.badgeText}>{(item.averageScore / 10).toFixed(1)}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      <Text style={styles.meta} numberOfLines={1}>
        {[item.seasonYear, item.episodes ? `${item.episodes} eps` : null].filter(Boolean).join(' · ')}
      </Text>
    </PressableScale>
  );
}

export function Shelf({ items, width, gutter = space.lg }: { items: Media[]; width?: number; gutter?: number }) {
  return (
    <FlatList
      horizontal
      data={items}
      keyExtractor={(m) => String(m.id)}
      renderItem={({ item }) => <AnimeCard item={item} width={width} />}
      {...LEAN_SHELF}
      // Room below for the card shadows
      contentContainerStyle={{ paddingHorizontal: gutter, gap: space.md, paddingBottom: space.sm }}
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
  badge: {
    position: 'absolute',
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
  format: { top: 6, left: 6, maxWidth: '85%' },
  score: { bottom: 6, right: 6 },
  airingDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'], flexShrink: 1 },
  title: { color: colors.text, fontSize: 14, fontWeight: '600', marginTop: space.sm, lineHeight: 19 },
  meta: { color: colors.muted, fontSize: 12, lineHeight: 16, marginTop: 2 },
});
