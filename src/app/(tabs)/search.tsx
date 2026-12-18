import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import SlidersHorizontalIcon from '@hugeicons/core-free-icons/SlidersHorizontalIcon';
import { HugeiconsIcon } from '@hugeicons/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimeCard } from '@/components/anime-card';
import { BottomSheet } from '@/components/bottom-sheet';
import { Icon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { AnimeCardSkeleton } from '@/components/skeleton';
import { showToast } from '@/components/toast';
import { Button, Empty, ErrorBox, SectionTitle } from '@/components/ui';
import { sharedAnimeId } from '@/lib/anime-link';
import { useList, type ListKind, type Media } from '@/lib/api';
import {
  addRecentSearch, clearRecentSearches, GENRES, POPULAR_TAGS, removeRecentSearch, topGenre,
  type BrowseFilters, useBrowseResults, useGenreCovers, useSearchState, useTagCatalog, YEARS,
} from '@/lib/browse';
import { LEAN_LIST, useKeepAlive } from '@/lib/memory';
import { useSettings } from '@/lib/settings';
import { colors, font, radius, space } from '@/lib/theme';

const GUTTER = space.lg + space.xs;
const THIS_YEAR = YEARS[0];
const TABS = [
  { id: 'personal', title: 'For you' },
  { id: 'trending', title: 'Trending' },
  { id: 'year', title: 'This year' },
  { id: 'popular', title: 'Popular' },
  { id: 'upcoming', title: 'Upcoming' },
  { id: 'browse', title: 'Browse' },
] as const;
type Feed = (typeof TABS)[number]['id'];
type Filters = { genre?: string; tag?: string; year?: number };

export default function SearchRoute() {
  const { feed, request } = useLocalSearchParams<{ feed?: string; request?: string }>();
  const initialFeed = TABS.find((tab) => tab.id === feed)?.id ?? 'personal';
  return <DiscoverScreen key={request ?? initialFeed} initialFeed={initialFeed} />;
}

function DiscoverScreen({ initialFeed }: { initialFeed: Feed }) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [feed, setFeed] = useState(initialFeed);
  const [filters, setFilters] = useState<Filters>({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const adult = useSettings().settings.showAdult;
  const hasRecent = useSearchState((state) => state.recent.length > 0);
  const linkedAnime = sharedAnimeId(text);
  const alive = useKeepAlive();

  useEffect(() => {
    const timer = setTimeout(() => setQuery(linkedAnime === null ? text.trim() : ''), 400);
    return () => clearTimeout(timer);
  }, [text, linkedAnime]);

  const { genre, tag, year } = filters;
  const genreStrip = useRef<ComponentRef<typeof ScrollView>>(null);
  const genreBounds = useRef(new Map<string, { x: number; width: number }>());
  const genreOffset = useRef(0);
  const { width } = useWindowDimensions();
  useEffect(() => {
    const chip = genreBounds.current.get(genre ?? '');
    if (!chip) {
      genreStrip.current?.scrollTo({ x: 0, animated: true });
      return;
    }
    const left = chip.x - GUTTER;
    const right = chip.x + chip.width + GUTTER;
    if (left < genreOffset.current || right > genreOffset.current + width) {
      const x = left < genreOffset.current ? left : right - width;
      genreStrip.current?.scrollTo({ x: Math.max(0, x), animated: true });
    }
  }, [genre, width]);
  const filterCount = Number(!!genre) + Number(!!tag) + Number(!!year);
  const hasQuery = query.length >= 2;
  const filtering = hasQuery || filterCount > 0;
  const showRecent = focused && hasRecent && text.trim().length === 0 && !filtering;

  const openSharedSeries = () => {
    if (linkedAnime === null) return;
    Keyboard.dismiss();
    setText('');
    setQuery('');
    router.push({ pathname: '/anime/[id]', params: { id: String(linkedAnime) } });
  };

  const selectFeed = (next: Feed) => {
    Keyboard.dismiss();
    if (next === feed && !filtering && !text.trim()) return;
    setFeed(next);
    setText('');
    setQuery('');
    setFilters({});
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <Text style={styles.title} accessibilityRole="header">Discover</Text>
      <View style={styles.searchRow}>
        <View style={[styles.searchField, focused && styles.searchFocused]}>
          <Icon name="search" size={20} color={colors.muted} />
          <TextInput
            value={text}
            onChangeText={setText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder="Search anime"
            accessibilityLabel="Search anime or paste a Foxlight link"
            placeholderTextColor={colors.muted}
            style={styles.input}
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => {
              if (linkedAnime !== null) openSharedSeries();
              else {
                setQuery(text.trim());
                addRecentSearch(text);
              }
            }}
          />
          {text ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search"
              onPress={() => { setText(''); setQuery(''); }} style={styles.clearIcon}>
              <Icon name="close-circle" size={20} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={filterCount ? `Filters, ${filterCount} active` : 'Filters'}
          onPress={() => { Keyboard.dismiss(); setFiltersOpen(true); }}
          style={({ pressed }) => [styles.filterButton, filterCount > 0 && styles.filterActive, pressed && styles.pressed]}>
          <HugeiconsIcon icon={SlidersHorizontalIcon} size={22} color={filterCount ? colors.accent : colors.text} strokeWidth={1.8} />
          {filterCount > 0 && <Text style={styles.filterBadge}>{filterCount}</Text>}
        </Pressable>
      </View>

      {linkedAnime !== null ? (
        <View style={styles.shared}><Button label="Open shared series" onPress={openSharedSeries} /></View>
      ) : (
        <>
          <FeedTabs selected={filtering ? undefined : feed} onSelect={selectFeed} />
          <ScrollView ref={genreStrip} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            onScroll={event => { genreOffset.current = event.nativeEvent.contentOffset.x; }} scrollEventThrottle={16}
            style={styles.genreStrip} contentContainerStyle={styles.chipRow}>
            <FilterPill label="All genres" selected={!genre} onPress={() => setFilters({ ...filters, genre: undefined })} />
            {(adult ? [...GENRES, 'Hentai'] : GENRES).map((value) => (
              <View key={value} onLayout={event => { genreBounds.current.set(value, event.nativeEvent.layout); }}>
                <FilterPill label={value} selected={genre === value} onPress={() => {
                  Keyboard.dismiss();
                  setFilters(current => ({ ...current, genre: current.genre === value ? undefined : value }));
                }} />
              </View>
            ))}
          </ScrollView>
          {(tag || year) && <View style={styles.applied}>
            {tag ? <FilterPill label={tag} selected remove onPress={() => setFilters({ ...filters, tag: undefined })} /> : null}
            {year ? <FilterPill label={String(year)} selected remove onPress={() => setFilters({ ...filters, year: undefined })} /> : null}
          </View>}

          <View style={styles.results}>
            {!alive ? null : filtering ? (
              <BrowseGrid
                key={JSON.stringify([query, genre, tag, year, adult])}
                filters={{ search: hasQuery ? query : undefined, genre, tag, year, adult }}
                onOpen={hasQuery ? () => addRecentSearch(query) : undefined}
              />
            ) : showRecent || feed === 'browse' ? (
              <BrowseDirectory onSearch={setText} onFilter={setFilters} filters={filters} recentOnly={showRecent} />
            ) : feed === 'personal' || feed === 'year' ? (
              <BrowseFeed key={feed} feed={feed} adult={adult} />
            ) : (
              <CatalogFeed key={feed} feed={feed} />
            )}
          </View>
        </>
      )}

      {filtersOpen && <FilterSheet
        initial={filters} adult={adult} onClose={() => setFiltersOpen(false)}
        onApply={(next) => { setFilters(next); setFiltersOpen(false); }}
      />}
    </View>
  );
}

function FeedTabs({ selected, onSelect }: { selected?: Feed; onSelect: (feed: Feed) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      style={styles.tabStrip} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
      {TABS.map(({ id, title }) => (
        <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: selected === id }}
          onPress={() => onSelect(id)} style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
          <Text style={[styles.tabText, selected === id && styles.tabActive]}>{title}</Text>
          {selected === id ? <View style={styles.tabIndicator} /> : null}
        </Pressable>
      ))}
    </ScrollView>
  );
}

function FilterPill({ label, selected, remove, onPress }: { label: string; selected?: boolean; remove?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={remove ? `Remove ${label} filter` : label}
      accessibilityState={remove ? undefined : { selected: !!selected }} onPress={onPress}
      style={({ pressed }) => [styles.pill, selected && styles.pillSelected, pressed && styles.pressed]}>
      <Text style={[styles.pillText, selected && styles.pillTextSelected]}>{label}</Text>
      {remove ? <Icon name="close" size={14} color={colors.bg} /> : null}
    </Pressable>
  );
}

function CatalogFeed({ feed }: { feed: ListKind }) {
  const list = useList(feed);
  return <PosterGrid items={list.data?.results ?? []} loading={list.isPending} refreshing={list.isRefetching}
    error={list.isError ? list.error?.message : undefined} onRefresh={() => { void list.refetch(); }} />;
}

function BrowseFeed({ feed, adult }: { feed: 'personal' | 'year'; adult: boolean }) {
  const genreCounts = useSearchState((state) => state.genres);
  const favourite = topGenre(genreCounts);
  const filters = feed === 'year' ? { year: THIS_YEAR, adult } : { genre: favourite ?? 'Action', adult };
  return (
    <BrowseGrid
      key={JSON.stringify(filters)}
      filters={filters}
      header={feed === 'personal' && favourite ? (
        <Text accessibilityRole="header" style={styles.feedHeading}>Because you like {favourite}</Text>
      ) : undefined}
    />
  );
}

function BrowseGrid({ filters, header, onOpen }: {
  filters: BrowseFilters;
  header?: ReactNode;
  onOpen?: () => void;
}) {
  const results = useBrowseResults(filters);
  const loadMore = () => {
    if (results.hasNextPage && !results.isFetching) {
      void results.fetchNextPage({ cancelRefetch: false });
    }
  };

  let footer: ReactNode;
  if (results.isFetchingNextPage) {
    footer = <ActivityIndicator color={colors.accent} accessibilityLabel="Loading more" style={styles.gridFooter} />;
  } else if (results.hasNextPage) {
    footer = (
      <Button
        label={results.isFetchNextPageError ? 'Retry loading more' : 'Load more'}
        icon={results.isFetchNextPageError ? 'refresh' : 'chevron-down'}
        variant="ghost"
        disabled={results.isFetching}
        onPress={loadMore}
      />
    );
  }

  return (
    <PosterGrid
      items={results.data ?? []}
      loading={results.isPending}
      refreshing={results.isRefetching}
      error={results.error?.message}
      onRefresh={() => { void results.refetch(); }}
      onOpen={onOpen}
      onEnd={results.isFetchNextPageError ? undefined : loadMore}
      header={header}
      footer={footer}
    />
  );
}

function PosterGrid({
  items, loading, refreshing, error, onRefresh, onOpen, onEnd, header, footer,
}: {
  items: Media[];
  loading: boolean;
  refreshing: boolean;
  error?: string;
  onRefresh: () => void;
  onOpen?: () => void;
  onEnd?: () => void;
  header?: ReactNode;
  footer?: ReactNode;
}) {
  const { width, fontScale } = useWindowDimensions();
  const columns = width / fontScale < 300 ? 2 : 3;
  const cardWidth = (width - GUTTER * 2 - space.md * (columns - 1)) / columns;
  if (loading) {
    return (
      <View accessibilityLabel="Loading results" style={styles.skeletonGrid}>
        {Array.from({ length: columns * 3 }, (_, index) => <AnimeCardSkeleton key={index} width={cardWidth} />)}
      </View>
    );
  }
  if (error && !items.length) return <ErrorBox message={error} onRetry={onRefresh} />;
  if (!items.length) return <Empty icon="sad-outline" title="No matches" hint="Try another title, genre or filter." />;
  return (
    <FlatList
      key={columns} data={items} numColumns={columns} keyExtractor={(item) => String(item.id)}
      keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" {...LEAN_LIST}
      columnWrapperStyle={styles.posterRow} contentContainerStyle={styles.posterGrid}
      renderItem={({ item }) => <AnimeCard item={item} width={cardWidth} onOpen={onOpen} />}
      onRefresh={onRefresh} refreshing={refreshing} onEndReached={onEnd} onEndReachedThreshold={1.5}
      ListHeaderComponent={header ? <>{header}</> : undefined}
      ListFooterComponent={footer ? <>{footer}</> : undefined}
    />
  );
}

function FilterSheet({ initial, adult, onClose, onApply }: {
  initial: Filters;
  adult: boolean;
  onClose: () => void;
  onApply: (next: Filters) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [allTags, setAllTags] = useState(false);
  const tags = draft.tag && !(POPULAR_TAGS as readonly string[]).includes(draft.tag) ? [draft.tag, ...POPULAR_TAGS] : POPULAR_TAGS;
  return (
    <BottomSheet visible title="Filters" onClose={onClose} scrollable>
      <ScrollView style={styles.filterScroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.filterGroups}>
        <FilterGroup title="Genre">
          <FilterPill label="Any genre" selected={!draft.genre} onPress={() => setDraft({ ...draft, genre: undefined })} />
          {(adult ? [...GENRES, 'Hentai'] : GENRES).map((value) => (
            <FilterPill key={value} label={value} selected={draft.genre === value}
              onPress={() => setDraft({ ...draft, genre: draft.genre === value ? undefined : value })} />
          ))}
        </FilterGroup>
        <FilterGroup title="Tag" right={
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: allTags }}
            style={styles.textAction} onPress={() => setAllTags(!allTags)}>
            <Text style={styles.link}>{allTags ? 'Popular tags' : 'All tags'}</Text>
          </Pressable>
        }>
          <FilterPill label="Any tag" selected={!draft.tag} onPress={() => setDraft({ ...draft, tag: undefined })} />
          {!allTags && tags.map((value) => (
            <FilterPill key={value} label={value} selected={draft.tag === value}
              onPress={() => setDraft({ ...draft, tag: draft.tag === value ? undefined : value })} />
          ))}
        </FilterGroup>
        {allTags && <TagCatalog adult={adult} selected={draft.tag} onPick={(tag) => {
          setDraft({ ...draft, tag: draft.tag === tag ? undefined : tag });
          setAllTags(false);
        }} />}
        <FilterGroup title="Year">
          <FilterPill label="Any year" selected={!draft.year} onPress={() => setDraft({ ...draft, year: undefined })} />
          {YEARS.map((value) => (
            <FilterPill key={value} label={String(value)} selected={draft.year === value}
              onPress={() => setDraft({ ...draft, year: draft.year === value ? undefined : value })} />
          ))}
        </FilterGroup>
      </ScrollView>
      <View style={styles.filterActions}>
        <Button label="Reset" variant="ghost" onPress={() => onApply({})} />
        <Button label="Show results" onPress={() => onApply(draft)} style={styles.applyButton} />
      </View>
    </BottomSheet>
  );
}

function FilterGroup({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <View>
      <View style={styles.groupHeader}><Text accessibilityRole="header" style={styles.groupTitle}>{title}</Text>{right}</View>
      <View style={styles.filterWrap}>{children}</View>
    </View>
  );
}

function TagCatalog({ adult, selected, onPick }: { adult: boolean; selected?: string; onPick: (tag: string) => void }) {
  const catalog = useTagCatalog(adult);
  if (catalog.isLoading) return <ActivityIndicator color={colors.accent} accessibilityLabel="Loading tags" />;
  if (catalog.isError) return <ErrorBox message={catalog.error.message} onRetry={() => { void catalog.refetch(); }} />;
  return (
    <View style={styles.filterGroups}>
      {catalog.data?.map(({ category, tags }) => (
        <FilterGroup key={category} title={category}>
          {tags.map((tag) => <FilterPill key={tag} label={tag} selected={tag === selected} onPress={() => onPick(tag)} />)}
        </FilterGroup>
      ))}
    </View>
  );
}

function BrowseDirectory({ onSearch, onFilter, filters, recentOnly }: {
  onSearch: (text: string) => void;
  onFilter: (filters: Filters) => void;
  filters: Filters;
  recentOnly: boolean;
}) {
  const recent = useSearchState((state) => state.recent);
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.directory}>
      {recent.length > 0 && <>
        <SectionTitle gutter={GUTTER} right={
          <Pressable accessibilityRole="button" accessibilityLabel="Clear search history" style={styles.textAction}
            onPress={() => showToast('Search history cleared', { label: 'Undo', onPress: clearRecentSearches() })}>
            <Text style={styles.link}>Clear</Text>
          </Pressable>
        }>Recent searches</SectionTitle>
        <View style={styles.recentGroup}>
          {recent.slice(0, 6).map((query) => (
            <View key={query} style={styles.recentRow}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Search again for ${query}`}
                style={({ pressed }) => [styles.recentSearch, pressed && styles.pressed]} onPress={() => onSearch(query)}>
                <Icon name="time-outline" size={17} color={colors.muted} />
                <Text style={styles.recentText} numberOfLines={1}>{query}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${query} from history`}
                style={styles.clearIcon} onPress={() => showToast(`Removed “${query}”`, { label: 'Undo', onPress: removeRecentSearch(query) })}>
                <Icon name="close" size={16} color={colors.muted} />
              </Pressable>
            </View>
          ))}
        </View>
      </>}
      {!recentOnly && <BrowseTopics onFilter={(next) => onFilter({ ...filters, ...next })} />}
    </ScrollView>
  );
}

function BrowseTopics({ onFilter }: { onFilter: (filters: Filters) => void }) {
  const { width } = useWindowDimensions();
  const covers = useGenreCovers();
  const tileWidth = (width - GUTTER * 2 - space.md) / 2;
  return (
    <>
      <SectionTitle gutter={GUTTER}>Browse genres</SectionTitle>
      <View style={styles.tiles}>
        {GENRES.map((genre) => (
          <PressableScale key={genre} accessibilityRole="button" accessibilityLabel={`Browse ${genre}`}
            style={[styles.tile, { width: tileWidth }]} onPress={() => onFilter({ genre })}>
            <GenreTile genre={genre} image={covers.data?.[genre]?.image} featured={covers.data?.[genre]?.title} />
          </PressableScale>
        ))}
      </View>
      <SectionTitle gutter={GUTTER}>Browse by tag</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {POPULAR_TAGS.map((tag) => <FilterPill key={tag} label={tag} onPress={() => onFilter({ tag })} />)}
      </ScrollView>
      <SectionTitle gutter={GUTTER}>Browse by year</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {YEARS.map((year) => <FilterPill key={year} label={String(year)} onPress={() => onFilter({ year })} />)}
      </ScrollView>
    </>
  );
}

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
  screen: { flex: 1, backgroundColor: colors.bg },
  title: { color: colors.text, ...font.largeTitle, fontSize: 30, lineHeight: 36, letterSpacing: -0.8, marginHorizontal: GUTTER, marginBottom: space.md },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: GUTTER },
  searchField: {
    flex: 1, minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: space.sm,
    paddingLeft: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, backgroundColor: colors.surface,
  },
  searchFocused: { borderColor: colors.accent },
  input: { flex: 1, color: colors.text, ...font.subhead, paddingRight: space.xs, paddingVertical: space.sm },
  clearIcon: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  filterButton: {
    width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  filterActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  filterBadge: {
    position: 'absolute', top: -3, right: -3, minWidth: 17, borderRadius: radius.pill, paddingHorizontal: 4,
    backgroundColor: colors.accent, color: colors.bg, textAlign: 'center', fontSize: 11, fontWeight: '800',
  },
  shared: { padding: GUTTER },
  results: { flex: 1, overflow: 'hidden' },
  tabStrip: { flexGrow: 0, flexShrink: 0, marginTop: space.xs },
  tabs: { gap: space.xs, paddingHorizontal: GUTTER - space.sm },
  tab: { alignItems: 'center', justifyContent: 'center', minHeight: 48, paddingHorizontal: space.sm, paddingBottom: space.sm },
  tabText: { color: colors.muted, ...font.subhead, fontWeight: '600' },
  tabActive: { color: colors.text },
  tabIndicator: { width: 20, height: 3, borderRadius: 2, backgroundColor: colors.accent, position: 'absolute', bottom: 5, alignSelf: 'center' },
  genreStrip: { flexGrow: 0, flexShrink: 0, marginBottom: space.sm },
  chipRow: { paddingHorizontal: GUTTER, gap: space.sm, paddingVertical: space.xs },
  applied: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: GUTTER, paddingBottom: space.sm, gap: space.sm },
  pill: {
    maxWidth: '100%', minHeight: 44, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: space.xs,
    borderRadius: radius.pill, backgroundColor: colors.surface, paddingHorizontal: space.md, paddingVertical: space.xs,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  pillSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  pillText: { color: colors.text, fontSize: 14, lineHeight: 19, fontWeight: '600', flexShrink: 1 },
  pillTextSelected: { color: colors.bg },
  pressed: { opacity: 0.7 },
  posterGrid: { paddingHorizontal: GUTTER, paddingTop: space.xs, paddingBottom: space.xl, gap: space.lg },
  posterRow: { gap: space.md },
  skeletonGrid: { flex: 1, alignContent: 'flex-start', flexDirection: 'row', flexWrap: 'wrap', gap: space.md, rowGap: space.lg, paddingHorizontal: GUTTER, paddingTop: space.xs },
  gridFooter: { padding: space.md },
  feedHeading: { color: colors.text, ...font.headline, paddingVertical: space.xs },
  filterScroll: { flexGrow: 0, flexShrink: 1 },
  filterGroups: { gap: space.lg, paddingBottom: space.md },
  groupHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  groupTitle: { color: colors.text, ...font.headline },
  filterWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  filterActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  applyButton: { flexGrow: 1 },
  directory: { paddingBottom: space.xl },
  textAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.xs },
  link: { color: colors.accent, ...font.footnote, fontWeight: '800' },
  recentGroup: { marginHorizontal: GUTTER, backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  recentRow: { flexDirection: 'row', alignItems: 'center' },
  recentSearch: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, minHeight: 48 },
  recentText: { flex: 1, color: colors.text, ...font.subhead },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingHorizontal: GUTTER },
  tile: { height: 104, borderRadius: radius.lg },
  tileFill: { flex: 1, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface },
  tileLabel: { flex: 1, justifyContent: 'flex-end', padding: space.md, gap: 2 },
  tileText: { color: colors.text, ...font.headline },
  tileSub: { color: colors.text, ...font.caption, opacity: 0.85 },
});
