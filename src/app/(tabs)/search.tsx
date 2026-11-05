import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimeCard, Shelf } from '@/components/anime-card';
import { BottomSheet } from '@/components/bottom-sheet';
import { Icon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { AnimeCardSkeleton, ShelfSkeleton, useDelayed } from '@/components/skeleton';
import { showToast } from '@/components/toast';
import { Chip, Empty, ErrorBox, SectionTitle } from '@/components/ui';
import {
  addRecentSearch,
  clearRecentSearches,
  GENRES,
  POPULAR_TAGS,
  removeRecentSearch,
  topGenre,
  useBrowse,
  useBrowseResults,
  useGenreCovers,
  useSearchState,
  useTagCatalog,
  YEARS,
} from '@/lib/browse';
import { useSettings } from '@/lib/settings';
import { LEAN_LIST, useKeepAlive } from '@/lib/memory';
import { colors, font, radius, shadow, space } from '@/lib/theme';

const COLS = 3;
const THIS_YEAR = YEARS[0];

// Each genre's colour, tinted over its cover art
const GENRE_COLORS: Record<string, [string, string]> = {
  Action: ['#FF5F6D', '#C2185B'],
  Adventure: ['#F7971E', '#E65100'],
  Comedy: ['#F9D423', '#F57F17'],
  Drama: ['#8E2DE2', '#4A00E0'],
  Fantasy: ['#00C9FF', '#2962FF'],
  Horror: ['#434343', '#1A1A1A'],
  Mecha: ['#606C88', '#3F4C6B'],
  Music: ['#FF6FD8', '#AD1457'],
  Mystery: ['#3A1C71', '#1A0B3A'],
  Psychological: ['#0F2027', '#2C5364'],
  Romance: ['#FF758C', '#D81B60'],
  'Sci-Fi': ['#00B4DB', '#0083B0'],
  'Slice of Life': ['#56AB2F', '#2E7D32'],
  Sports: ['#F2994A', '#EB5757'],
  Supernatural: ['#7F00FF', '#4527A0'],
  Thriller: ['#B24592', '#5E1B4F'],
};

/** Every AniList tag, grouped by category */
function TagSheet({
  visible,
  adult,
  selected,
  onClose,
  onPick,
}: {
  visible: boolean;
  adult: boolean;
  selected?: string;
  onClose: () => void;
  onPick: (tag: string) => void;
}) {
  const catalog = useTagCatalog(adult);
  return (
    <BottomSheet visible={visible} title="All tags" subtitle="Themes, settings and character types from AniList" onClose={onClose}>
      {catalog.isLoading ? (
        <ActivityIndicator color={colors.accent} style={{ marginVertical: space.xl }} />
      ) : catalog.isError ? (
        <ErrorBox message={(catalog.error as Error).message} onRetry={() => catalog.refetch()} />
      ) : (
        <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingBottom: space.lg }}>
          {(catalog.data ?? []).map((g) => (
            <View key={g.category} style={{ marginBottom: space.lg }}>
              <Text style={styles.tagCategory}>{g.category}</Text>
              <View style={styles.tagWrap}>
                {g.tags.map((t) => (
                  <Chip key={t} label={t} active={selected === t} onPress={() => onPick(t)} />
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </BottomSheet>
  );
}

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState<string | undefined>();
  const [tag, setTag] = useState<string | undefined>();
  const [year, setYear] = useState<number | undefined>();
  const adult = useSettings().settings.showAdult;

  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 400);
    return () => clearTimeout(t);
  }, [text]);

  const filtering = query.length >= 2 || !!genre || !!tag || !!year;
  const results = useBrowseResults({ search: query.length >= 2 ? query : undefined, genre, tag, year, adult }, filtering);
  const skeleton = useDelayed(results.isLoading);
  const cardW = (width - space.lg * 2 - space.md * (COLS - 1)) / COLS;
  // Left behind for a while: drop the covers (search text and filters are kept)
  const alive = useKeepAlive();

  // A search counts as "used" once the user opens one of its results
  const remember = () => {
    if (query.length >= 2) addRecentSearch(query);
  };

  return (
    <View style={{ flex: 1, paddingTop: insets.top + space.md }}>
      <Text style={styles.h1} accessibilityRole="header">
        Search
      </Text>
      <View style={styles.bar}>
        <Icon name="search" size={18} color={colors.muted} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Titles, e.g. Frieren"
          placeholderTextColor={colors.muted}
          style={styles.input}
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={() => {
            setQuery(text.trim());
            addRecentSearch(text);
          }}
        />
        {text ? (
          <Pressable onPress={() => setText('')} hitSlop={15} accessibilityRole="button" accessibilityLabel="Clear search">
            <Icon name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      {!alive ? null : filtering ? (
        <>
          <FilterRows genre={genre} tag={tag} year={year} adult={adult} onGenre={setGenre} onTag={setTag} onYear={setYear} />
          {results.isLoading ? (
            skeleton ? (
              <View accessibilityLabel="Loading results" style={styles.grid}>
                {Array.from({ length: 9 }, (_, i) => (
                  <AnimeCardSkeleton key={i} width={cardW} />
                ))}
              </View>
            ) : null
          ) : results.isError ? (
            <ErrorBox message={(results.error as Error).message} onRetry={() => results.refetch()} />
          ) : !results.data?.length ? (
            <Empty icon="sad-outline" title="No matches" hint="Try another title, genre or year." />
          ) : (
            <FlatList
              data={results.data}
              numColumns={COLS}
              keyExtractor={(m) => String(m.id)}
              keyboardDismissMode="on-drag"
              {...LEAN_LIST}
              columnWrapperStyle={{ gap: space.md }}
              contentContainerStyle={{ padding: space.lg, gap: space.lg }}
              renderItem={({ item }) => (
                <View onTouchEnd={remember}>
                  <AnimeCard item={item} width={cardW} />
                </View>
              )}
              // Keep loading as the end comes into view
              onEndReachedThreshold={1.5}
              onEndReached={() => {
                if (results.hasNextPage && !results.isFetchingNextPage) results.fetchNextPage();
              }}
              ListFooterComponent={
                results.isFetchingNextPage ? (
                  <ActivityIndicator color={colors.accent} style={{ marginVertical: space.lg }} accessibilityLabel="Loading more" />
                ) : undefined
              }
            />
          )}
        </>
      ) : (
        <Discover onSearch={setText} onGenre={setGenre} onTag={setTag} onYear={setYear} adult={adult} />
      )}
    </View>
  );
}

/** Genre, tag and year selectors kept visible while filtering, so they can be combined. */
function FilterRows({
  genre,
  tag,
  year,
  adult,
  onGenre,
  onTag,
  onYear,
}: {
  genre?: string;
  tag?: string;
  year?: number;
  adult: boolean;
  onGenre: (g?: string) => void;
  onTag: (t?: string) => void;
  onYear: (y?: number) => void;
}) {
  const [allTags, setAllTags] = useState(false);
  // A tag picked from the full list leads the row, so the active filter is always visible
  const tags: string[] = tag && !(POPULAR_TAGS as readonly string[]).includes(tag) ? [tag, ...POPULAR_TAGS] : [...POPULAR_TAGS];
  return (
    <View style={{ gap: space.sm, paddingTop: space.md }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        <Chip label="All genres" active={!genre} onPress={() => onGenre(undefined)} />
        {(adult ? [...GENRES, 'Hentai'] : GENRES).map((g) => (
          <Chip key={g} label={g} active={genre === g} onPress={() => onGenre(genre === g ? undefined : g)} />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        <Chip label="All tags…" onPress={() => setAllTags(true)} />
        <Chip label="Any tag" active={!tag} onPress={() => onTag(undefined)} />
        {tags.map((t) => (
          <Chip key={t} label={t} active={tag === t} onPress={() => onTag(tag === t ? undefined : t)} />
        ))}
      </ScrollView>
      <TagSheet
        visible={allTags}
        adult={adult}
        selected={tag}
        onClose={() => setAllTags(false)}
        onPick={(t) => {
          onTag(t);
          setAllTags(false);
        }}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        <Chip label="Any year" active={!year} onPress={() => onYear(undefined)} />
        {YEARS.map((y) => (
          <Chip key={y} label={String(y)} active={year === y} onPress={() => onYear(year === y ? undefined : y)} />
        ))}
      </ScrollView>
    </View>
  );
}

function Discover({
  onSearch,
  onGenre,
  onTag,
  onYear,
  adult,
}: {
  onSearch: (q: string) => void;
  onGenre: (g: string) => void;
  onTag: (t: string) => void;
  onYear: (y: number) => void;
  adult: boolean;
}) {
  const { width } = useWindowDimensions();
  const recent = useSearchState((s) => s.recent);
  const genreCounts = useSearchState((s) => s.genres);
  const favourite = useMemo(() => topGenre(genreCounts), [genreCounts]);

  const forYou = useBrowse({ genre: favourite ?? 'Action', adult });
  const thisYear = useBrowse({ year: THIS_YEAR, adult });
  const covers = useGenreCovers();
  const forYouSkeleton = useDelayed(forYou.isLoading);
  const thisYearSkeleton = useDelayed(thisYear.isLoading);
  const tileW = (width - space.lg * 2 - space.md) / 2;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space.xxl }}>
      {recent.length ? (
        <>
          <SectionTitle
            right={
              <Pressable
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Clear search history"
                onPress={() => {
                  const undo = clearRecentSearches();
                  showToast('Search history cleared', { label: 'Undo', onPress: undo });
                }}>
                <Text style={styles.link}>Clear</Text>
              </Pressable>
            }>
            Recent
          </SectionTitle>
          {recent.slice(0, 6).map((q) => (
            <Pressable
              key={q}
              onPress={() => onSearch(q)}
              accessibilityRole="button"
              accessibilityLabel={`Search again for ${q}`}
              style={({ pressed }) => [styles.recentRow, pressed && { backgroundColor: colors.surface }]}>
              <Icon name="time-outline" size={18} color={colors.muted} />
              <Text style={styles.recentText} numberOfLines={1}>
                {q}
              </Text>
              <Pressable
                hitSlop={14}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${q} from history`}
                onPress={() => {
                  const undo = removeRecentSearch(q);
                  showToast(`Removed “${q}”`, { label: 'Undo', onPress: undo });
                }}>
                <Icon name="close" size={16} color={colors.muted} />
              </Pressable>
            </Pressable>
          ))}
        </>
      ) : null}

      <SectionTitle>{favourite ? `Because you like ${favourite}` : 'Popular in Action'}</SectionTitle>
      {forYou.isLoading ? (
        <View style={{ height: 236 }}>{forYouSkeleton ? <ShelfSkeleton /> : null}</View>
      ) : (
        <Shelf items={forYou.data?.results ?? []} />
      )}

      <SectionTitle>{`Top of ${THIS_YEAR}`}</SectionTitle>
      {thisYear.isLoading ? (
        <View style={{ height: 236 }}>{thisYearSkeleton ? <ShelfSkeleton /> : null}</View>
      ) : (
        <Shelf items={thisYear.data?.results ?? []} />
      )}

      <SectionTitle>Browse genres</SectionTitle>
      <View style={styles.tiles}>
        {GENRES.map((g) => (
          <PressableScale
            key={g}
            onPress={() => onGenre(g)}
            accessibilityRole="button"
            accessibilityLabel={`Browse ${g}`}
            style={[styles.tile, { width: tileW }]}>
            <GenreTile genre={g} image={covers.data?.[g]?.image} featured={covers.data?.[g]?.title} />
          </PressableScale>
        ))}
      </View>

      <SectionTitle>Browse by tag</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {POPULAR_TAGS.map((t) => (
          <Chip key={t} label={t} onPress={() => onTag(t)} />
        ))}
      </ScrollView>

      <SectionTitle>Browse by year</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {YEARS.map((y) => (
          <Chip key={y} label={String(y)} onPress={() => onYear(y)} />
        ))}
      </ScrollView>
    </ScrollView>
  );
}

/** Cover art of the genre's most popular anime under a tint of the genre's colour */
function GenreTile({ genre, image, featured }: { genre: string; image?: string; featured?: string }) {
  const [from, to] = GENRE_COLORS[genre];
  return (
    <View style={styles.tileFill}>
      {/* Plain colour until the art arrives (and if it never does) */}
      <LinearGradient colors={[from, to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {image ? (
        <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} recyclingKey={image} />
      ) : null}
      <LinearGradient
        colors={[`${from}F2`, `${to}A6`, `${to}1A`]}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.tileLabel}>
        <Text style={styles.tileText} numberOfLines={1}>
          {genre}
        </Text>
        {featured ? (
          <Text style={styles.tileSub} numberOfLines={1}>
            {featured}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { color: colors.text, ...font.largeTitle, paddingHorizontal: space.lg, marginBottom: space.md },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.lg,
    paddingHorizontal: space.md,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: { flex: 1, color: colors.text, fontSize: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, rowGap: space.lg, padding: space.lg },
  chipRow: { paddingHorizontal: space.lg, gap: space.sm, paddingVertical: 4 },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tagCategory: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: space.sm },
  link: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 48,
    paddingHorizontal: space.lg,
  },
  recentText: { flex: 1, color: colors.text, fontSize: 15 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingHorizontal: space.lg },
  tile: { height: 104, borderRadius: radius.lg, ...shadow.card },
  tileFill: { flex: 1, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface },
  tileLabel: { flex: 1, justifyContent: 'flex-end', padding: space.md, gap: 2 },
  tileText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 1 },
  },
  tileSub: { color: 'rgba(255,255,255,0.8)', fontSize: 11, fontWeight: '600', maxWidth: '85%' },
});
