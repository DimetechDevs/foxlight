import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Shelf } from '@/components/anime-card';
import { Icon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { ContinueShelf, useRecentHistory } from '@/components/continue-watching';
import { HeroSkeleton, ShelfSkeleton, useDelayed } from '@/components/skeleton';
import { Button, ErrorBox, SectionTitle } from '@/components/ui';
import { UpdateBanner } from '@/components/update-banner';
import { ListKind, Media, titleOf, useList, useSpotlight } from '@/lib/api';
import { useDownloads } from '@/lib/downloads';
import { colors, font, radius, space } from '@/lib/theme';

const HOME_GUTTER = space.lg + space.xs;
const POSTER_WIDTH = 112;

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const spotlight = useSpotlight();
  const history = useRecentHistory();
  const hasDownloads = useDownloads((s) => Object.values(s.entries).some((entry) => entry.status === 'done'));
  const heroSkeleton = useDelayed(spotlight.isLoading);
  const { width, fontScale } = useWindowDimensions();
  const heroWidth = Math.min(540, Math.max(1, width - HOME_GUTTER * 2));
  const heroHeight = Math.round(Math.min(150, heroWidth / 2) + 180 * Math.max(1, fontScale));

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: space.xxl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}>
      <HomeHeader topInset={insets.top} />
      <UpdateBanner />

      {(spotlight.isError || spotlight.isPaused) && !spotlight.data ? (
        <View style={styles.spotlightError}>
          <ErrorBox message="Spotlight is unavailable." onRetry={() => spotlight.refetch()} />
          {hasDownloads && <Button label="Open downloads" icon="download" onPress={() => router.push('/downloads')} />}
          <Button label="Open settings" icon="settings-outline" variant="ghost" onPress={() => router.push('/settings')} />
        </View>
      ) : spotlight.isLoading ? (
        <HeroSkeleton visible={heroSkeleton} width={heroWidth} height={heroHeight} gutter={(width - heroWidth) / 2} />
      ) : (
        <Hero key={heroWidth} items={spotlight.data?.results ?? []} width={heroWidth} height={heroHeight} gutter={(width - heroWidth) / 2} />
      )}

      {history.length > 0 && (
        <>
          <SectionTitle gutter={HOME_GUTTER} right={<HomeSectionLink label="Library" onPress={() => router.navigate('/library')} />}>
            Continue watching
          </SectionTitle>
          <ContinueShelf items={history.slice(0, 10)} />
        </>
      )}

      <ListSection title="Trending now" kind="trending" />
      <ListSection title="All-time popular" kind="popular" />
      <ListSection title="Coming soon" kind="upcoming" />
    </ScrollView>
  );
}

function HomeSectionLink({ label, accessibilityLabel, onPress }: { label: string; accessibilityLabel?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.sectionLink, pressed && { opacity: 0.65 }]}>
      <Text style={styles.sectionLinkText}>{label}</Text>
    </Pressable>
  );
}

function ListSection({ title, kind }: { title: string; kind: Exclude<ListKind, 'recent'> }) {
  const q = useList(kind);
  const skeleton = useDelayed(q.isLoading);
  const { fontScale } = useWindowDimensions();
  const shelfHeight = Math.ceil(POSTER_WIDTH * 1.5 + 54 * fontScale + 18);
  return (
    <>
      <SectionTitle gutter={HOME_GUTTER} right={(
        <HomeSectionLink label="See all" accessibilityLabel={`See all ${title.toLowerCase()} anime`}
          onPress={() => router.navigate({ pathname: '/search', params: { feed: kind, request: String(Date.now()) } })} />
      )}>{title}</SectionTitle>
      {q.isLoading ? (
        // Reserve the shelf height so nothing jumps when cards arrive
        <View style={{ height: shelfHeight }}>{skeleton ? <ShelfSkeleton width={POSTER_WIDTH} gutter={HOME_GUTTER} /> : null}</View>
      ) : q.isError ? (
        <View style={styles.spotlightError}>
          <ErrorBox message="Could not load this list." onRetry={() => { void q.refetch(); }} />
        </View>
      ) : (
        <Shelf items={q.data?.results ?? []} width={POSTER_WIDTH} gutter={HOME_GUTTER} />
      )}
    </>
  );
}

function Hero({ items, width, height, gutter }: { items: Media[]; width: number; height: number; gutter: number }) {
  const list = useRef<FlatList<Media>>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const slides = items.slice(0, 8);
  const count = slides.length;
  const step = width + space.md;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!active || !focused || paused || touching || reduceMotion || count < 2) return;
    const timer = setTimeout(() => {
      const next = (index + 1) % count;
      list.current?.scrollToOffset({ offset: next * step, animated: next !== 0 });
      setIndex(next);
    }, 6000);
    return () => clearTimeout(timer);
  }, [active, focused, paused, touching, reduceMotion, index, count, step]);

  if (!count) return null;
  return (
    <View>
      <FlatList
        ref={list}
        horizontal
        data={slides}
        keyExtractor={(m) => String(m.id)}
        showsHorizontalScrollIndicator={false}
        initialNumToRender={3}
        windowSize={5}
        snapToInterval={step}
        disableIntervalMomentum
        decelerationRate="fast"
        getItemLayout={(_, i) => ({ length: width, offset: i * step, index: i })}
        contentContainerStyle={{ paddingHorizontal: gutter, gap: space.md }}
        onTouchStart={() => setTouching(true)}
        onTouchEnd={() => setTouching(false)}
        onTouchCancel={() => setTouching(false)}
        onScroll={(event) => {
          const page = Math.round(event.nativeEvent.contentOffset.x / step);
          setIndex(Math.max(0, Math.min(count - 1, page)));
        }}
        scrollEventThrottle={32}
        renderItem={({ item }) => (
          <PressableScale
            onPress={() => router.push({ pathname: '/anime/[id]', params: { id: String(item.id) } })}
            accessibilityRole="button"
            accessibilityLabel={`View series: ${titleOf(item.title)}`}
            pressedScale={0.97}
            style={[styles.heroCard, { width, height }]}>
            <View style={styles.heroClip}>
              <Image
                source={item.bannerImage || item.coverImage.extraLarge || item.coverImage.large}
                style={[StyleSheet.absoluteFill, { backgroundColor: item.coverImage.color || colors.surfaceAlt }]}
                contentFit="cover"
                transition={250}
              />
              <LinearGradient
                colors={['transparent', 'rgba(14,15,20,0.75)', colors.bg]}
                locations={[0.12, 0.58, 1]}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.heroBody}>
                <View style={styles.heroEyebrow}>
                  <Text style={styles.heroTag}>Spotlight</Text>
                  {item.averageScore ? (
                    <View style={styles.heroScore}>
                      <Icon name="star" size={13} color={colors.accent} />
                      <Text style={styles.heroScoreText}>{(item.averageScore / 10).toFixed(1)}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.heroTitle} numberOfLines={2}>
                  {titleOf(item.title)}
                </Text>
                <Text style={styles.heroMeta} numberOfLines={1}>
                  {[item.seasonYear, item.format, item.episodes ? `${item.episodes} eps` : null, ...item.genres.slice(0, 2)].filter(Boolean).join(' · ')}
                </Text>
                <View style={styles.heroCta}>
                  <Text style={styles.heroCtaText}>View series</Text>
                  <Icon name="chevron-forward" size={16} color={colors.bg} />
                </View>
              </View>
            </View>
          </PressableScale>
        )}
      />
      {count > 1 && <View style={styles.dots}>
        {slides.map((m, i) => (
          <View key={m.id} style={[styles.dot, i === index && styles.dotActive]} />
        ))}
      </View>}
      {count > 1 && !reduceMotion && (
        <Pressable accessibilityRole="button" accessibilityLabel={paused ? 'Play carousel' : 'Pause carousel'}
          style={({ pressed }) => [styles.pause, { right: gutter + space.sm }, pressed && { opacity: 0.7 }]}
          onPress={() => setPaused(value => !value)}>
          <Icon name={paused ? 'play' : 'pause'} size={18} color={colors.text} />
        </Pressable>
      )}
    </View>
  );
}

function HomeHeader({ topInset }: { topInset: number }) {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const timer = setTimeout(() => setToday(new Date()), midnight.getTime() - Date.now());
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setToday(new Date());
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [today]);

  return (
    <View style={[styles.header, { paddingTop: topInset + space.sm }]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.wordmark} accessibilityRole="header">
          Fox<Text style={styles.wordmarkAccent}>light</Text>
        </Text>
        <Text style={styles.date}>
          {today.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
        </Text>
      </View>
      <Pressable
        onPress={() => router.navigate('/search')}
        accessibilityRole="button"
        accessibilityLabel="Search anime"
        style={({ pressed }) => [styles.search, pressed && styles.searchPressed]}>
        <Icon name="search" size={23} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: HOME_GUTTER, paddingBottom: space.md, gap: space.md },
  wordmark: { color: colors.text, ...font.largeTitle, fontSize: 30, lineHeight: 36, letterSpacing: -0.8 },
  date: { ...font.footnote, color: colors.muted, fontWeight: '500', marginTop: 2 },
  pause: {
    position: 'absolute', top: space.sm, width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)',
  },
  wordmarkAccent: { color: colors.accent },
  search: { backgroundColor: colors.surface, width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  searchPressed: { backgroundColor: colors.surfaceAlt },
  heroCard: { borderRadius: radius.xl, backgroundColor: colors.surfaceAlt },
  heroClip: { flex: 1, borderRadius: radius.xl, overflow: 'hidden' },
  heroTag: {
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.accent,
    color: colors.bg,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  heroEyebrow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  heroScore: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  heroScoreText: { color: colors.text, ...font.footnote, fontVariant: ['tabular-nums'] },
  heroBody: { position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: space.sm },
  heroTitle: { color: colors.text, fontSize: 24, fontWeight: '700', lineHeight: 30, letterSpacing: -0.45 },
  heroMeta: { color: 'rgba(255,255,255,0.8)', ...font.footnote, fontWeight: '500' },
  heroCta: {
    marginTop: space.sm,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    paddingHorizontal: space.lg,
    minHeight: 48,
    borderRadius: radius.md,
  },
  heroCtaText: { color: colors.bg, fontWeight: '800', fontSize: 14, flexShrink: 1 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space.md },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotActive: { width: 18, backgroundColor: colors.accent },
  sectionLink: { minHeight: 48, justifyContent: 'center', paddingLeft: space.md },
  sectionLinkText: { color: colors.accent, ...font.footnote, fontWeight: '700' },
  spotlightError: { marginHorizontal: HOME_GUTTER, gap: space.sm },
});
