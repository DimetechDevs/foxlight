import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Shelf } from '@/components/anime-card';
import { openEpisode } from '@/components/continue-watching';
import { DownloadButton, DownloadTarget } from '@/components/download-button';
import { QualitySheet } from '@/components/quality-sheet';
import { showToast } from '@/components/toast';
import { EpisodeSkeleton, Skeleton, useDelayed } from '@/components/skeleton';
import { Button, Chip, ErrorBox, SectionTitle } from '@/components/ui';
import { EpisodeRow, Media, titleOf, useEpisodes, useInfo } from '@/lib/api';
import { downloadId, enqueueDownload, getDownload } from '@/lib/downloads';
import { recordGenres } from '@/lib/browse';
import { toggleBookmark, useLibrary } from '@/lib/library';
import { QualityOption, useQualities } from '@/lib/qualities';
import { AudioPref, useSettings } from '@/lib/settings';
import { colors, radius, space } from '@/lib/theme';

const PAGE = 50;

export default function AnimeScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const id = Number(idParam);
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();

  const info = useInfo(id);
  const eps = useEpisodes(id);
  const history = useLibrary((s) => s.history[id]);
  const progress = useLibrary((s) => s.progress[id]);
  const bookmarked = useLibrary((s) => Boolean(s.bookmarks[id]));

  const [audio, setAudio] = useState<AudioPref>(history?.audio ?? settings.audio);
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);

  const hasDub = useMemo(() => eps.data?.episodes.some((e) => Object.keys(e.dub).length) ?? false, [eps.data]);
  const effectiveAudio: AudioPref = audio === 'dub' && !hasDub ? 'sub' : audio;
  const list = useMemo(
    () => (eps.data?.episodes ?? []).filter((e) => Object.keys(e[effectiveAudio]).length > 0),
    [eps.data, effectiveAudio],
  );
  const pages = Math.ceil(list.length / PAGE);
  const visible = list.slice(page * PAGE, page * PAGE + PAGE);
  const infoSkeleton = useDelayed(info.isLoading);
  const episodesSkeleton = useDelayed(eps.isLoading);

  // Learn which genres the user opens most, for search suggestions
  const genres = info.data?.genres;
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

  if (info.isLoading) return <DetailsSkeleton visible={infoSkeleton} topInset={insets.top} />;
  if (info.isError || !info.data)
    return <ErrorBox message={(info.error as Error)?.message || 'Not found'} onRetry={() => info.refetch()} />;

  const m = info.data;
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
          onPress={() => router.back()}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={[styles.iconBtn, { top: insets.top + space.sm, left: space.md }]}>
          <Icon name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Pressable
          hitSlop={8}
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
        {eps.isLoading ? (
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
            {visible.length ? (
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

      {eps.isLoading ? (
        episodesSkeleton ? (
          <View accessibilityLabel="Loading episodes">
            <Text style={styles.searching}>Searching servers… the first visit can take ~20s</Text>
            {Array.from({ length: 6 }, (_, i) => (
              <EpisodeSkeleton key={i} />
            ))}
          </View>
        ) : null
      ) : eps.isError ? (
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
          download={{
            animeId: id,
            animeTitle: title,
            cover,
            episode: item.number,
            episodeTitle: item.title,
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
}: {
  ep: EpisodeRow;
  fallbackImage: string;
  current: boolean;
  progress?: { position: number; duration: number };
  onPress: () => void;
  onRequestDownload: () => void;
  download: DownloadTarget;
}) {
  const pct = progress && progress.duration > 0 ? Math.min(1, progress.position / progress.duration) : 0;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.ep, current && styles.epCurrent, pressed && { opacity: 0.7 }]}>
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
      <DownloadButton target={download} onRequest={onRequestDownload} />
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
  dlAll: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  epThumb: { width: 120, height: 68, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  epTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: 'rgba(255,255,255,0.25)' },
  epFill: { height: 3, backgroundColor: colors.accent },
  epNum: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  epTitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
});
