import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Dimensions, FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Shelf } from '@/components/anime-card';
import { PressableScale } from '@/components/pressable-scale';
import { ContinueShelf, useRecentHistory } from '@/components/continue-watching';
import { HeroSkeleton, ShelfSkeleton, useDelayed } from '@/components/skeleton';
import { Button, ErrorBox, SectionTitle } from '@/components/ui';
import { UpdateBanner } from '@/components/update-banner';
import { ListKind, Media, titleOf, useList, useSpotlight } from '@/lib/api';
import { colors, radius, shadow, space } from '@/lib/theme';

const { width: SCREEN_W } = Dimensions.get('window');
const SHELF_H = 236;
const HERO_W = SCREEN_W - space.lg * 2;
const HERO_H = Math.round(HERO_W * 1.15);

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const spotlight = useSpotlight();
  const history = useRecentHistory();
  const heroSkeleton = useDelayed(spotlight.isLoading);

  const onRefresh = async () => {
    setRefreshing(true);
    await queryClient.invalidateQueries();
    setRefreshing(false);
  };

  if (spotlight.isError && !spotlight.data) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <ErrorBox
          message={`Can't reach the server.\n${(spotlight.error as Error).message}`}
          onRetry={() => spotlight.refetch()}
        />
        <Button
          label="Open settings"
          icon="settings-outline"
          variant="ghost"
          onPress={() => router.push('/settings')}
          style={{ margin: space.xl }}
        />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: space.xxl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}>
      {spotlight.isLoading ? (
        <HeroSkeleton topInset={insets.top} visible={heroSkeleton} />
      ) : (
        <Hero items={spotlight.data?.results ?? []} topInset={insets.top} />
      )}

      {history.length > 0 && (
        <>
          <SectionTitle>Continue watching</SectionTitle>
          <ContinueShelf items={history.slice(0, 10)} />
        </>
      )}

      <ListSection title="Trending now" kind="trending" />
      <ListSection title="All-time popular" kind="popular" />
      <ListSection title="Coming soon" kind="upcoming" />
    </ScrollView>
  );
}

function ListSection({ title, kind }: { title: string; kind: ListKind }) {
  const q = useList(kind);
  const skeleton = useDelayed(q.isLoading);
  return (
    <>
      <SectionTitle>{title}</SectionTitle>
      {q.isLoading ? (
        // Reserve the shelf height so nothing jumps when cards arrive
        <View style={{ height: SHELF_H }}>{skeleton ? <ShelfSkeleton /> : null}</View>
      ) : q.isError ? (
        <Text style={styles.inlineError}>Could not load this list.</Text>
      ) : (
        <Shelf items={q.data?.results ?? []} />
      )}
    </>
  );
}

function Hero({ items, topInset }: { items: Media[]; topInset: number }) {
  const [index, setIndex] = useState(0);
  if (!items.length) return <View style={{ height: topInset + space.lg }} />;
  const slides = items.slice(0, 8);

  return (
    <View>
      <TodayHeader topInset={topInset} />
      <UpdateBanner />
      <FlatList
        horizontal
        data={slides}
        keyExtractor={(m) => String(m.id)}
        showsHorizontalScrollIndicator={false}
        // Each slide is a near-full-screen image: keep only the neighbours of the visible one
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        windowSize={3}
        removeClippedSubviews
        // Card-by-card paging with the next card peeking in, like the App Store
        snapToInterval={HERO_W + space.md}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md, paddingBottom: space.lg }}
        // Track the card while swiping: Android doesn't always report the end of a snapped fling
        onScroll={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / (HERO_W + space.md));
          if (i !== index) setIndex(i);
        }}
        scrollEventThrottle={32}
        renderItem={({ item, index: i }) => (
          <PressableScale
            onPress={() => router.push({ pathname: '/anime/[id]', params: { id: String(item.id) } })}
            accessibilityRole="button"
            accessibilityLabel={`Spotlight ${i + 1}: ${titleOf(item.title)}`}
            pressedScale={0.97}
            style={styles.heroCard}>
            <View style={styles.heroClip}>
              <Image
                source={item.coverImage.extraLarge || item.bannerImage || item.coverImage.large}
                style={[StyleSheet.absoluteFill, { backgroundColor: item.coverImage.color || colors.surfaceAlt }]}
                contentFit="cover"
                transition={250}
              />
              <LinearGradient
                colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0.92)']}
                locations={[0, 0.25, 0.5, 1]}
                style={StyleSheet.absoluteFill}
              />
              <Text style={styles.heroTag}>SPOTLIGHT · #{i + 1}</Text>
              <View style={styles.heroBody}>
                <Text style={styles.heroTitle} numberOfLines={2}>
                  {titleOf(item.title)}
                </Text>
                <Text style={styles.heroMeta} numberOfLines={1}>
                  {[item.format, item.seasonYear, item.genres.slice(0, 3).join(' · ')].filter(Boolean).join('  •  ')}
                </Text>
                <View style={styles.heroCta}>
                  <Icon name="play" size={16} color="#111" />
                  <Text style={styles.heroCtaText}>Watch now</Text>
                </View>
              </View>
            </View>
          </PressableScale>
        )}
      />
      <View style={styles.dots}>
        {slides.map((m, i) => (
          <View key={m.id} style={[styles.dot, i === index && styles.dotActive]} />
        ))}
      </View>
    </View>
  );
}

/** App Store style "Today" heading with the date above it. */
function TodayHeader({ topInset }: { topInset: number }) {
  const date = new Date()
    .toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
    .toUpperCase();
  return (
    <View style={[styles.today, { paddingTop: topInset + space.md }]}>
      <Text style={styles.todayDate}>{date}</Text>
      <Text style={styles.todayTitle} accessibilityRole="header">
        Today
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  today: { paddingHorizontal: space.lg, paddingBottom: space.md },
  todayDate: { color: colors.muted, fontSize: 13, fontWeight: '700', letterSpacing: 0.4 },
  todayTitle: { color: colors.text, fontSize: 34, fontWeight: '800', letterSpacing: 0.2 },
  heroCard: { width: HERO_W, height: HERO_H, borderRadius: radius.xl, backgroundColor: colors.surfaceAlt, ...shadow.hero },
  heroClip: { flex: 1, borderRadius: radius.xl, overflow: 'hidden' },
  heroTag: {
    position: 'absolute',
    top: space.lg,
    left: space.lg,
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  heroBody: { position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: 6 },
  heroTitle: { color: '#fff', fontSize: 28, fontWeight: '800', lineHeight: 33 },
  heroMeta: { color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '600' },
  heroCta: {
    marginTop: space.sm,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    paddingHorizontal: space.lg,
    height: 40,
    borderRadius: radius.pill,
  },
  heroCtaText: { color: '#111', fontWeight: '800', fontSize: 14 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space.md },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotActive: { width: 18, backgroundColor: colors.accent },
  inlineError: { color: colors.muted, paddingHorizontal: space.lg },
});
