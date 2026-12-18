import Share01Icon from '@hugeicons/core-free-icons/Share01Icon';
import { HugeiconsIcon } from '@hugeicons/react-native';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Shelf } from '@/components/anime-card';
import { openEpisode } from '@/components/continue-watching';
import { DownloadButton, DownloadTarget } from '@/components/download-button';
import { QualitySheet } from '@/components/quality-sheet';
import { showToast } from '@/components/toast';
import { EpisodeSkeleton, Skeleton, useDelayed } from '@/components/skeleton';
import { Button, Chip, ErrorBox, SectionTitle } from '@/components/ui';
import { EpisodeRow, Media, MediaFull, titleOf, useEpisodes, useInfo } from '@/lib/api';
import { animeLink } from '@/lib/anime-link';
import { downloadId, enqueueDownload, getDownload, setEpisodeImage, useDownloads } from '@/lib/downloads';
import { recordGenres } from '@/lib/browse';
import { toggleBookmark, useLibrary } from '@/lib/library';
import { QualityOption, useQualities } from '@/lib/qualities';
import { AudioPref, useSettings } from '@/lib/settings';
import { LEAN_LIST, releaseImages } from '@/lib/memory';
import { colors, radius, space } from '@/lib/theme';

const PAGE = 50;

export default function AnimeScreen() {
  const { id: idParam, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const id = Number(idParam);
  // Opened from a Downloads folder: downloaded episodes stand out, the rest are greyed out
  const fromDownloads = from === 'downloads';
  const insets = useSafeAreaInsets();
  // Banner, poster and episode thumbnails: hand their memory back once the page closes
  useEffect(() => () => releaseImages(), []);
  const { settings } = useSettings();

  const info = useInfo(id);
  const eps = useEpisodes(id);

  const allDownloads = useDownloads((s) => s.settled);
  const saved = useMemo(() => Object.values(allDownloads).filter((d) => d.animeId === id), [allDownloads, id]);
  const isSaved = (n: number, a: AudioPref) => saved.some((d) => d.episode === n && d.audio === a && d.status === 'done');

  // Build the list from what's downloaded when the server can't list episodes (offline), and
  // while it's still searching when opened from Downloads, so those show up instantly
  const episodes = useMemo<EpisodeRow[] | undefined>(() => {
    if (eps.data) return eps.data.episodes;
    if (!eps.isError && !fromDownloads) return undefined;
    const rows = new Map<number, EpisodeRow>();
    for (const d of saved) {
      if (d.status !== 'done') continue;
      const row = rows.get(d.episode) ?? { number: d.episode, title: d.episodeTitle, filler: false, sub: {}, dub: {} };
      row[d.audio] = { downloaded: d.id };
      rows.set(d.episode, row);
    }
    return [...rows.values()].sort((a, b) => a.number - b.number);
  }, [eps.data, eps.isError, saved, fromDownloads]);
  const history = useLibrary((s) => s.history[id]);
  const progress = useLibrary((s) => s.progress[id]);
  const bookmarked = useLibrary((s) => Boolean(s.bookmarks[id]));

  const [audio, setAudio] = useState<AudioPref>(history?.audio ?? settings.audio);
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);

  const hasDub = useMemo(() => episodes?.some((e) => Object.keys(e.dub).length) ?? false, [episodes]);
  const effectiveAudio: AudioPref = audio === 'dub' && !hasDub ? 'sub' : audio;
  const list = useMemo(
    () => (episodes ?? []).filter((e) => Object.keys(e[effectiveAudio]).length > 0),
    [episodes, effectiveAudio],
  );
  const pages = Math.ceil(list.length / PAGE);
  const visible = list.slice(page * PAGE, page * PAGE + PAGE);
  const infoSkeleton = useDelayed(info.isLoading);
  const episodesSkeleton = useDelayed(eps.isLoading);

  // Give older downloads their episode thumbnails once the server lists them
  useEffect(() => {
    if (!eps.data) return;
    for (const d of saved) {
      if (d.episodeImage) continue;
      const img = eps.data.episodes.find((e) => e.number === d.episode)?.image;
      if (img) setEpisodeImage(d.id, img);
    }
  }, [eps.data, saved]);

  // Learn which genres the user opens most, for search suggestions
  const genres = info.data?.genres;
  // 18+ anime can be watched (when allowed in Settings) but never downloaded
  const noDownloads = !!info.data?.isAdult;
  useEffect(() => {
    if (genres) recordGenres(genres);
  }, [genres]);

  // Quality picker for downloads: probes the servers of the (first) chosen episode
  const [picker, setPicker] = useState<{ episodes: EpisodeRow[] } | null>(null);
  const qualities = useQualities(
    settings.serverUrl,
    id,
    picker?.episodes[0],
    effectiveAudio,
    info.data?.duration ?? null,
    !!picker,
  );

  // With downloads on the phone the page can render from them right away (and fully offline)
  const local = saved[0];
  if (!info.data && !local) {
    if (info.isLoading) return <DetailsSkeleton visible={infoSkeleton} topInset={insets.top} />;
    return <ErrorBox message={(info.error as Error)?.message || 'Not found'} onRetry={() => info.refetch()} />;
  }

  const m: MediaFull = info.data ?? {
    id,
    title: { romaji: local.animeTitle, english: local.animeTitle, native: null },
    coverImage: { large: local.coverFile || local.cover },
    bannerImage: null,
    format: null,
    season: null,
    seasonYear: null,
    episodes: null,
    duration: null,
    status: '',
    averageScore: null,
    genres: [],
    nextAiringEpisode: null,
    description: null,
  };
  const title = titleOf(m.title);
  const cover = m.coverImage.extraLarge || m.coverImage.large;
  const description = (m.description || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim();

  const play = (ep: EpisodeRow) =>
    openEpisode({
      animeId: id,
      episode: ep.number,
      audio: effectiveAudio,
      provider: history?.episode === ep.number ? history.provider : undefined,
    });

  const resumeEp = history ? list.find((e) => e.number === history.episode) : undefined;
  const firstEp = list[0];

  const related = [
    ...(m.relations?.edges ?? [])
      .filter((e) => e.node.type === 'ANIME' && ['SEQUEL', 'PREQUEL', 'SIDE_STORY', 'PARENT'].includes(e.relationType))
      .map((e) => e.node as Media),
    ...(m.recommendations?.nodes ?? []).map((n) => n.mediaRecommendation).filter((x): x is Media => !!x),
  ];

  const header = (
    <View>
      <View style={{ height: 240 + insets.top }}>
        <Image source={m.bannerImage || cover} style={StyleSheet.absoluteFill} contentFit="cover" />
        <View style={styles.bannerShade} />
        <Pressable
          onPress={() => router.canGoBack() ? router.back() : router.replace('/')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={[styles.iconBtn, { top: insets.top + space.sm, left: space.md }]}>
          <Icon name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Pressable
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel="Share series"
          onPress={() => {
            Share.share({
              message: `Watch ${title} on Foxlight\n${animeLink(id)}\n\nIf the link doesn't open, paste it into Foxlight Search.`,
            }).catch(() => showToast('Could not open sharing. Try again.'));
          }}
          style={[styles.iconBtn, { top: insets.top + space.sm, right: space.md + 48 }]}>
          <HugeiconsIcon icon={Share01Icon} size={22} color={colors.text} strokeWidth={2} />
        </Pressable>
        <Pressable
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={bookmarked ? 'Remove from library' : 'Save to library'}
          onPress={() => {
            toggleBookmark({ animeId: id, title, cover });
            if (bookmarked)
              showToast('Removed from library', {
                label: 'Undo',
                onPress: () => toggleBookmark({ animeId: id, title, cover }),
              });
            else showToast('Saved to library');
          }}
          style={[styles.iconBtn, { top: insets.top + space.sm, right: space.md }]}>
          <Icon name={bookmarked ? 'bookmark' : 'bookmark-outline'} size={20} color={bookmarked ? colors.accent : colors.text} />
        </Pressable>
      </View>

      <View style={styles.top}>
        <Image source={cover} style={styles.poster} contentFit="cover" />
        <View style={{ flex: 1, gap: 4, paddingTop: 70 }}>
          <Text style={styles.title} numberOfLines={3}>
            {title}
          </Text>
          <Text style={styles.meta}>
            {[m.format, m.seasonYear, m.status?.replace(/_/g, ' ').toLowerCase()].filter(Boolean).join(' · ')}
          </Text>
          {m.averageScore ? (
            <Text style={[styles.meta, { color: colors.accent, fontWeight: '700', fontVariant: ['tabular-nums'] }]}>★ {(m.averageScore / 10).toFixed(1)}</Text>
          ) : null}
        </View>
      </View>

      <View style={{ paddingHorizontal: space.lg, gap: space.md, marginTop: space.lg }}>
        {eps.isLoading && !list.length ? (
          <Button label="Finding episodes…" icon="hourglass-outline" onPress={() => {}} disabled />
        ) : resumeEp ? (
          <Button
            label={`Resume episode ${resumeEp.number}`}
            icon="play"
            onPress={() => openEpisode({ animeId: id, episode: resumeEp.number, audio: history!.audio, provider: history!.provider })}
          />
        ) : firstEp ? (
          <Button label={`Watch episode ${firstEp.number}`} icon="play" onPress={() => play(firstEp)} />
        ) : null}

        <View style={styles.genres}>
          {m.genres.map((g) => (
            <Text key={g} style={styles.genre}>
              {g}
            </Text>
          ))}
        </View>

        {description ? (
          <Pressable onPress={() => setExpanded((v) => !v)}>
            <Text style={styles.desc} numberOfLines={expanded ? undefined : 4}>
              {description}
            </Text>
            <Text style={styles.more}>{expanded ? 'Show less' : 'Show more'}</Text>
          </Pressable>
        ) : null}
      </View>

      <SectionTitle
        right={
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
            {visible.length && !noDownloads ? (
              <Pressable
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={`Download episodes ${visible[0].number} to ${visible[visible.length - 1].number}`}
                onPress={() => {
                  const todo = visible.filter((e) => !getDownload(downloadId(id, e.number, effectiveAudio)));
                  if (todo.length) setPicker({ episodes: todo });
                  else showToast('All shown episodes are already downloaded');
                }}
                style={styles.dlAll}>
                <Icon name="cloud-download-outline" size={22} color={colors.text} />
              </Pressable>
            ) : null}
            <Chip label="SUB" active={effectiveAudio === 'sub'} onPress={() => setAudio('sub')} />
            {hasDub ? <Chip label="DUB" active={effectiveAudio === 'dub'} onPress={() => setAudio('dub')} /> : null}
          </View>
        }>
        Episodes {list.length ? `(${list.length})` : ''}
      </SectionTitle>
      {noDownloads ? <Text style={styles.savedNote}>18+ anime can be watched but not downloaded.</Text> : null}
      {fromDownloads ? (
        <Text style={styles.savedNote}>
          {list.filter((e) => isSaved(e.number, effectiveAudio)).length} downloaded · others stream or download from the
          server
        </Text>
      ) : null}

      {pages > 1 ? (
        <FlatList
          horizontal
          data={Array.from({ length: pages }, (_, i) => i)}
          keyExtractor={(i) => String(i)}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm, paddingBottom: space.md }}
          renderItem={({ item: i }) => (
            <Chip
              label={`${i * PAGE + 1}–${Math.min(list.length, (i + 1) * PAGE)}`}
              active={i === page}
              onPress={() => setPage(i)}
            />
          )}
        />
      ) : null}

      {eps.isLoading && !list.length ? (
        episodesSkeleton ? (
          <View accessibilityLabel="Loading episodes">
            <Text style={styles.searching}>Searching servers…</Text>
            {Array.from({ length: 6 }, (_, i) => (
              <EpisodeSkeleton key={i} />
            ))}
          </View>
        ) : null
      ) : eps.isError && !list.length ? (
        <ErrorBox message={(eps.error as Error).message} onRetry={() => eps.refetch()} />
      ) : list.length === 0 ? (
        <Text style={styles.none}>No episodes available yet.</Text>
      ) : null}
    </View>
  );

  const startDownloads = (option: QualityOption) => {
    const episodes = picker?.episodes ?? [];
    episodes.forEach((e) =>
      enqueueDownload({
        animeId: id,
        animeTitle: title,
        cover,
        episode: e.number,
        episodeTitle: e.title,
        episodeImage: e.image,
        audio: effectiveAudio,
        quality: option.quality,
        // One episode: start with a server known to have this quality
        provider: episodes.length === 1 ? option.providers[0] : undefined,
      }),
    );
    showToast(
      episodes.length === 1
        ? `Downloading episode ${episodes[0].number} in ${option.quality}p`
        : `Downloading ${episodes.length} episodes in ${option.quality}p`,
    );
    setPicker(null);
  };

  return (
    <>
    <FlatList
      data={visible}
      {...LEAN_LIST}
      keyExtractor={(e) => String(e.number)}
      ListHeaderComponent={header}
      ListFooterComponent={
        related.length ? (
          <View style={{ paddingBottom: space.xxl + insets.bottom }}>
            <SectionTitle>You might also like</SectionTitle>
            <Shelf items={related.slice(0, 15)} />
          </View>
        ) : (
          <View style={{ height: space.xxl + insets.bottom }} />
        )
      }
      renderItem={({ item }) => (
        <EpisodeItem
          ep={item}
          fallbackImage={cover}
          current={history?.episode === item.number}
          progress={progress?.[item.number]}
          onPress={() => play(item)}
          onRequestDownload={() => setPicker({ episodes: [item] })}
          noDownload={noDownloads}
          dimmed={fromDownloads && !isSaved(item.number, effectiveAudio)}
          download={{
            animeId: id,
            animeTitle: title,
            cover,
            episode: item.number,
            episodeTitle: item.title,
            episodeImage: item.image,
            audio: effectiveAudio,
          }}
        />
      )}
    />
    <QualitySheet
      visible={!!picker}
      title={
        picker && picker.episodes.length > 1
          ? `Download ${picker.episodes.length} episodes`
          : `Download episode ${picker?.episodes[0]?.number ?? ''}`
      }
      subtitle={
        picker && picker.episodes.length > 1
          ? `Qualities found for episode ${picker.episodes[0].number}; others use the same or nearest lower`
          : `${effectiveAudio === 'dub' ? 'English dub' : 'Japanese with subtitles'}${settings.wifiOnly ? ' · starts on Wi-Fi' : ''}`
      }
      loading={qualities.isLoading}
      error={qualities.isError}
      options={qualities.data?.options ?? []}
      onRetry={() => qualities.refetch()}
      onPick={startDownloads}
      onClose={() => setPicker(null)}
    />
    </>
  );
}

/** Same layout as the loaded header: banner, overlapping poster, title lines, CTA. */
function DetailsSkeleton({ visible, topInset }: { visible: boolean; topInset: number }) {
  if (!visible) return null;
  return (
    <View accessibilityLabel="Loading">
      <Skeleton width="100%" height={240 + topInset} radius={0} />
      <View style={styles.top}>
        <Skeleton width={110} height={160} radius={radius.md} />
        <View style={{ flex: 1, gap: space.sm, paddingTop: 70 }}>
          <Skeleton width="90%" height={20} />
          <Skeleton width="60%" height={20} />
          <Skeleton width="45%" height={12} />
        </View>
      </View>
      <View style={{ paddingHorizontal: space.lg, gap: space.md, marginTop: space.lg }}>
        <Skeleton width="100%" height={44} radius={radius.md} />
        <Skeleton width="100%" height={12} />
        <Skeleton width="95%" height={12} />
        <Skeleton width="70%" height={12} />
      </View>
    </View>
  );
}

function EpisodeItem({
  ep,
  fallbackImage,
  current,
  progress,
  onPress,
  onRequestDownload,
  download,
  dimmed,
  noDownload,
}: {
  ep: EpisodeRow;
  fallbackImage: string;
  current: boolean;
  progress?: { position: number; duration: number };
  onPress: () => void;
  onRequestDownload: () => void;
  download: DownloadTarget;
  /** Not downloaded (shown greyed out on a downloads page; still streams and downloads) */
  dimmed?: boolean;
  noDownload?: boolean;
}) {
  const pct = progress && progress.duration > 0 ? Math.min(1, progress.position / progress.duration) : 0;
  return (
    <Pressable
      onPress={onPress}
      accessibilityHint={dimmed ? 'Not downloaded; plays from the server' : undefined}
      style={({ pressed }) => [
        styles.ep,
        current && styles.epCurrent,
        dimmed && styles.epDimmed,
        pressed && { opacity: dimmed ? 0.3 : 0.7 },
      ]}>
      <View>
        <Image source={ep.image || fallbackImage} style={styles.epThumb} contentFit="cover" />
        {pct > 0 ? (
          <View style={styles.epTrack}>
            <View style={[styles.epFill, { width: `${pct * 100}%` }]} />
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.epNum}>
          Episode {ep.number}
          {ep.filler ? <Text style={{ color: colors.danger }}> · Filler</Text> : null}
        </Text>
        <Text style={styles.epTitle} numberOfLines={2}>
          {ep.title}
        </Text>
      </View>
      {noDownload ? null : <DownloadButton target={download} onRequest={onRequestDownload} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bannerShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(14,15,20,0.55)' },
  iconBtn: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  top: { flexDirection: 'row', gap: space.lg, paddingHorizontal: space.lg, marginTop: -90 },
  poster: { width: 110, height: 160, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  title: { color: colors.text, fontSize: 20, fontWeight: '800', lineHeight: 25 },
  meta: { color: colors.muted, fontSize: 13, textTransform: 'capitalize' },
  genres: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  genre: {
    color: colors.text,
    fontSize: 12,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  desc: { color: '#C9CBD4', fontSize: 14, lineHeight: 20 },
  more: { color: colors.accent, fontSize: 13, fontWeight: '700', marginTop: 4 },
  none: { color: colors.muted, paddingHorizontal: space.lg },
  searching: { color: colors.muted, fontSize: 12, paddingHorizontal: space.lg, marginBottom: space.sm },
  ep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  epCurrent: { borderWidth: 1, borderColor: colors.accent },
  epDimmed: { opacity: 0.45 },
  savedNote: { color: colors.muted, fontSize: 12, paddingHorizontal: space.lg, marginTop: -space.sm, marginBottom: space.md },
  dlAll: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  epThumb: { width: 120, height: 68, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  epTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: 'rgba(255,255,255,0.25)' },
  epFill: { height: 3, backgroundColor: colors.accent },
  epNum: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  epTitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
});
