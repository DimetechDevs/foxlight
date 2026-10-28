import { Image } from 'expo-image';
import { Paths } from 'expo-file-system';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openEpisode } from '@/components/continue-watching';
import { formatBytes } from '@/components/download-button';
import { Icon, IconName } from '@/components/icon';
import { ProgressRing } from '@/components/progress-ring';
import { showToast } from '@/components/toast';
import { Chip, Empty } from '@/components/ui';
import {
  deleteDownload,
  DownloadEntry,
  formatEta,
  formatSpeed,
  pauseDownload,
  resumeDownload,
  storageUsed,
  useDownloads,
} from '@/lib/downloads';
import { colors, radius, space } from '@/lib/theme';

type AudioFilter = 'all' | 'sub' | 'dub';
/** Last chosen filter, kept while the app runs */
let lastFilter: AudioFilter = 'all';

/** Open/closed state of each anime folder, kept while the app runs */
const folderOpen = new Map<number, boolean>();

/** Deletes wait for the Undo window; the files are only removed when it closes */
const UNDO_MS = 7000;
const pendingDeletes = new Map<string, ReturnType<typeof setTimeout>>();

const continuous = Platform.OS === 'ios' ? ({ borderCurve: 'continuous' } as const) : null;

export default function DownloadsScreen() {
  const insets = useSafeAreaInsets();
  const entries = useDownloads((s) => s.entries);
  const blocked = useDownloads((s) => s.blocked);
  const [, rerender] = useState(0);
  const refresh = () => rerender((n) => n + 1);
  const [filter, setFilterState] = useState<AudioFilter>(lastFilter);
  const setFilter = (f: AudioFilter) => {
    lastFilter = f;
    setFilterState(f);
  };

  // Counts for the filter chips (everything not waiting to be deleted)
  const visible = Object.values(entries).filter((e) => !pendingDeletes.has(e.id));
  const counts = {
    all: visible.length,
    sub: visible.filter((e) => e.audio === 'sub').length,
    dub: visible.filter((e) => e.audio === 'dub').length,
  };

  const isOpen = (animeId: number, list: DownloadEntry[]) =>
    // Folders start closed, except ones with something still downloading
    folderOpen.get(animeId) ?? list.some((e) => e.status !== 'done');
  const toggle = (animeId: number, list: DownloadEntry[]) => {
    folderOpen.set(animeId, !isOpen(animeId, list));
    refresh();
  };

  const remove = (entry: DownloadEntry) => {
    if (entry.status === 'downloading' || entry.status === 'queued') pauseDownload(entry.id);
    const timer = setTimeout(() => {
      pendingDeletes.delete(entry.id);
      deleteDownload(entry.id);
      refresh();
    }, UNDO_MS);
    pendingDeletes.set(entry.id, timer);
    refresh();
    showToast(`Deleted episode ${entry.episode}`, {
      label: 'Undo',
      onPress: () => {
        clearTimeout(timer);
        pendingDeletes.delete(entry.id);
        refresh();
      },
    });
  };

  const sections = useMemo(() => {
    const byAnime = new Map<number, DownloadEntry[]>();
    for (const e of Object.values(entries)) {
      if (pendingDeletes.has(e.id)) continue;
      if (filter !== 'all' && e.audio !== filter) continue;
      byAnime.set(e.animeId, [...(byAnime.get(e.animeId) ?? []), e]);
    }
    return [...byAnime.values()]
      .map((list) => {
        const all = list.sort((a, b) => a.episode - b.episode || a.audio.localeCompare(b.audio));
        return { key: String(all[0].animeId), first: all[0], all };
      })
      .sort((a, b) => Math.max(...b.all.map((d) => d.createdAt)) - Math.max(...a.all.map((d) => d.createdAt)));
    // pendingDeletes is a module-level map; `refresh` re-renders after it changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, pendingDeletes.size, filter]);

  // Recomputed when entries change (a download finishes or is deleted)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const used = useMemo(() => storageUsed(), [entries]);
  const free = Paths.availableDiskSpace;

  return (
    <View style={{ flex: 1, paddingTop: insets.top + space.md }}>
      <Text style={styles.h1} accessibilityRole="header">
        Downloads
      </Text>
      <View style={styles.storageRow}>
        <Icon name="download" size={14} color={colors.muted} />
        <Text style={styles.storage}>
          {formatBytes(used)} used · {formatBytes(free)} free
        </Text>
      </View>

      {blocked ? (
        <View style={styles.banner}>
          <Icon name={blocked === 'wifi' ? 'wifi-outline' : 'cloud-offline-outline'} size={18} color={colors.text} />
          <Text style={styles.bannerText}>
            {blocked === 'wifi'
              ? 'Waiting for Wi-Fi. Turn off "Wi-Fi only" in Settings to use mobile data.'
              : 'Offline. Downloads will continue when you reconnect.'}
          </Text>
        </View>
      ) : null}

      {counts.all > 0 ? (
        <View style={styles.filters} accessibilityRole="tablist">
          <Chip label={`All  ${counts.all}`} active={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label={`Sub  ${counts.sub}`} active={filter === 'sub'} onPress={() => setFilter('sub')} />
          <Chip label={`Dub  ${counts.dub}`} active={filter === 'dub'} onPress={() => setFilter('dub')} />
        </View>
      ) : null}

      {counts.all > 0 && sections.length === 0 ? (
        <Empty
          icon="download-outline"
          title={filter === 'dub' ? 'No dubbed downloads' : 'No subbed downloads'}
          hint={`Your downloads are all ${filter === 'dub' ? 'subbed' : 'dubbed'}. Switch the filter to see them.`}
        />
      ) : sections.length === 0 ? (
        <Empty
          icon="download-outline"
          title="No downloads yet"
          hint="Tap the download icon next to any episode. Downloads play offline, only inside Foxlight."
        />
      ) : (
        <SectionList
          sections={sections.map((sec) => {
            const open = isOpen(sec.first.animeId, sec.all);
            return { ...sec, open, data: open ? sec.all : [] };
          })}
          keyExtractor={(e) => e.id}
          contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl }}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <FolderHeader
              first={section.first}
              all={section.all}
              open={section.open}
              onToggle={() => toggle(section.first.animeId, section.all)}
            />
          )}
          renderItem={({ item, index, section }) => (
            <EpisodeCard entry={item} last={index === section.data.length - 1} onDelete={() => remove(item)} />
          )}
          renderSectionFooter={() => <View style={{ height: space.md }} />}
        />
      )}
    </View>
  );
}

function FolderHeader({
  first,
  all,
  open,
  onToggle,
}: {
  first: DownloadEntry;
  all: DownloadEntry[];
  open: boolean;
  onToggle: () => void;
}) {
  const active = all.filter((e) => e.status !== 'done').length;
  const size = all.reduce((sum, e) => sum + e.bytes, 0);
  return (
    <View style={[styles.folder, open && styles.folderOpen]}>
      <Pressable
        onPress={() => router.push({ pathname: '/anime/[id]', params: { id: String(first.animeId), from: 'downloads' } })}
        accessibilityRole="button"
        accessibilityLabel={`Open ${first.animeTitle}, ${all.length} downloaded episodes`}
        style={({ pressed }) => [styles.folderMain, pressed && { opacity: 0.7 }]}>
        <Image source={first.coverFile || first.cover} style={styles.cover} contentFit="cover" />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.animeTitle} numberOfLines={2}>
            {first.animeTitle}
          </Text>
          <View style={styles.pills}>
            <Pill icon={open ? 'folder-open' : 'folder'} text={`${all.length} episode${all.length === 1 ? '' : 's'}`} accent />
            <Pill text={formatBytes(size)} />
            {active ? <Pill icon="arrow-down-circle-outline" text={`${active} active`} /> : null}
          </View>
        </View>
      </Pressable>
      <Pressable
        onPress={onToggle}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={open ? `Collapse ${first.animeTitle}` : `Expand ${first.animeTitle}`}
        style={({ pressed }) => [styles.roundBtn, pressed && styles.roundBtnPressed]}>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.text} />
      </Pressable>
    </View>
  );
}

function EpisodeCard({ entry, last, onDelete }: { entry: DownloadEntry; last: boolean; onDelete: () => void }) {
  const live = useDownloads((s) => (s.live?.id === entry.id ? s.live : null));
  const pct = entry.total > 0 ? entry.done / entry.total : 0;
  const done = entry.status === 'done';
  const preparing = entry.status === 'downloading' && (live?.phase === 'preparing' || entry.total === 0);
  const play = () => openEpisode({ animeId: entry.animeId, episode: entry.episode, audio: entry.audio });

  const detail = done
    ? null
    : entry.status === 'downloading'
      ? preparing
        ? 'Preparing… finding a server'
        : [
            `${Math.floor(pct * 100)}%`,
            live && live.speed > 0 ? formatSpeed(live.speed) : null,
            live?.eta != null ? formatEta(live.eta) : null,
          ]
            .filter(Boolean)
            .join(' · ')
      : entry.status === 'queued'
        ? 'Waiting in queue'
        : entry.status === 'paused'
          ? `Paused at ${Math.floor(pct * 100)}%`
          : `Failed: ${entry.error ?? 'unknown error'}`;

  const primary: { icon: IconName; label: string; onPress: () => void; filled?: boolean } = done
    ? { icon: 'play', label: `Play episode ${entry.episode}`, onPress: play, filled: true }
    : entry.status === 'error'
      ? { icon: 'refresh', label: 'Retry download', onPress: () => resumeDownload(entry.id) }
      : entry.status === 'paused'
        ? { icon: 'download', label: 'Resume download', onPress: () => resumeDownload(entry.id) }
        : { icon: 'pause', label: 'Pause download', onPress: () => pauseDownload(entry.id) };

  return (
    <Pressable
      onPress={done ? play : undefined}
      disabled={!done}
      accessibilityRole={done ? 'button' : undefined}
      accessibilityLabel={done ? `Play episode ${entry.episode}, ${entry.episodeTitle}` : undefined}
      style={({ pressed }) => [styles.card, last && styles.cardLast, pressed && { backgroundColor: colors.surfaceAlt }]}>
      <View style={styles.thumbWrap}>
        <Image source={entry.episodeImage || entry.coverFile || entry.cover} style={styles.thumb} contentFit="cover" />
        <View style={styles.thumbShade} />
        <View style={styles.thumbCenter}>
          {done ? (
            <View style={[styles.statusDot, { backgroundColor: colors.accent }]}>
              <Icon name="check" size={14} color="#111" />
            </View>
          ) : entry.status === 'error' ? (
            <View style={[styles.statusDot, { backgroundColor: colors.danger }]}>
              <Icon name="alert-circle-outline" size={16} color="#fff" weight="bold" />
            </View>
          ) : entry.status === 'queued' || preparing ? (
            <View style={[styles.statusDot, { backgroundColor: 'rgba(0,0,0,0.6)' }]}>
              <Icon name="time-outline" size={16} color="#fff" />
            </View>
          ) : (
            <ProgressRing progress={pct} size={36} stroke={3}>
              <Icon name={entry.status === 'paused' ? 'pause' : 'download'} size={14} color="#fff" />
            </ProgressRing>
          )}
        </View>
      </View>

      <View style={{ flex: 1, gap: 5 }}>
        <Text style={styles.epTitle} numberOfLines={1}>
          Episode {entry.episode}
        </Text>
        <Text style={styles.epSub} numberOfLines={1}>
          {entry.episodeTitle}
        </Text>
        {done ? (
          <View style={styles.pills}>
            {entry.quality ? <Pill text={`${entry.quality}p`} accent /> : null}
            <Pill text={entry.audio.toUpperCase()} />
            <Pill text={formatBytes(entry.bytes)} />
          </View>
        ) : (
          <>
            <Text style={[styles.detail, entry.status === 'error' && { color: colors.danger }]} numberOfLines={1}>
              {detail}
            </Text>
            {entry.status !== 'error' ? (
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${pct * 100}%` }, entry.status === 'paused' && styles.fillPaused]} />
              </View>
            ) : null}
          </>
        )}
      </View>

      <View style={styles.actions}>
        <Pressable
          onPress={primary.onPress}
          hitSlop={2}
          accessibilityRole="button"
          accessibilityLabel={primary.label}
          style={({ pressed }) => [
            styles.roundBtn,
            primary.filled && styles.roundBtnAccent,
            pressed && (primary.filled ? { opacity: 0.8 } : styles.roundBtnPressed),
          ]}>
          <Icon name={primary.icon} size={18} color={primary.filled ? '#111' : colors.text} />
        </Pressable>
        <Pressable
          onPress={onDelete}
          hitSlop={2}
          accessibilityRole="button"
          accessibilityLabel={`Delete episode ${entry.episode}`}
          style={({ pressed }) => [styles.roundBtn, pressed && styles.roundBtnPressed]}>
          <Icon name="trash-outline" size={18} color={colors.muted} />
        </Pressable>
      </View>
    </Pressable>
  );
}

function Pill({ text, icon, accent }: { text: string; icon?: IconName; accent?: boolean }) {
  return (
    <View style={[styles.pill, accent && styles.pillAccent]}>
      {icon ? <Icon name={icon} size={12} color={accent ? colors.accent : colors.muted} /> : null}
      <Text style={[styles.pillText, accent && { color: colors.accent }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { color: colors.text, fontSize: 28, fontWeight: '800', paddingHorizontal: space.lg },
  storageRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.lg, marginTop: 4 },
  storage: { color: colors.muted, fontSize: 13, fontVariant: ['tabular-nums'] },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    margin: space.lg,
    marginBottom: 0,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceAlt,
    ...continuous,
  },
  bannerText: { flex: 1, color: colors.text, fontSize: 13 },
  filters: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, marginTop: space.md },

  // Folder card; when open, the episode cards below continue it as one rounded group
  folder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...continuous,
  },
  folderOpen: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottomWidth: 0 },
  folderMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  cover: { width: 56, height: 80, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  animeTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },

  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 22,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  },
  pillAccent: { backgroundColor: colors.accentSoft },
  pillText: { color: colors.muted, fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },

  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.md,
    backgroundColor: colors.surface,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  cardLast: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
    ...continuous,
  },
  thumbWrap: { width: 104, height: 58, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
  thumb: { ...StyleSheet.absoluteFill },
  thumbShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.25)' },
  thumbCenter: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  statusDot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },

  epTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  epSub: { color: colors.muted, fontSize: 12 },
  detail: { color: colors.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
  fillPaused: { backgroundColor: colors.muted },

  actions: { gap: space.xs },
  roundBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  roundBtnAccent: { backgroundColor: colors.accent },
  roundBtnPressed: { backgroundColor: colors.border },
});
