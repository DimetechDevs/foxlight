import { Image } from 'expo-image';
import { Paths } from 'expo-file-system';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Platform, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { openEpisode } from '@/components/continue-watching';
import { formatBytes } from '@/components/download-button';
import { Icon, IconName } from '@/components/icon';
import { ProgressRing } from '@/components/progress-ring';
import { showToast } from '@/components/toast';
import { Button, Chip, Empty } from '@/components/ui';
import {
  deleteDownload,
  DownloadEntry,
  formatEta,
  formatSpeed,
  pauseAll,
  pauseDownload,
  resumeAll,
  resumeDownload,
  storageUsed,
  useDownloads,
} from '@/lib/downloads';
import { LEAN_LIST, useKeepAlive } from '@/lib/memory';
import { colors, font, radius, shadow, space } from '@/lib/theme';

type AudioFilter = 'all' | 'sub' | 'dub';
/** Last chosen filter, kept while the app runs */
let lastFilter: AudioFilter = 'all';

/** Open/closed state of each anime folder, kept while the app runs */
const folderOpen = new Map<number, boolean>();

const continuous = Platform.OS === 'ios' ? ({ borderCurve: 'continuous' } as const) : null;

export default function DownloadsScreen() {
  const insets = useSafeAreaInsets();
  // Left behind for a while: drop the covers and thumbnails
  const alive = useKeepAlive();
  const entries = useDownloads((s) => s.settled);
  const blocked = useDownloads((s) => s.blocked);
  const [, rerender] = useState(0);
  const refresh = () => rerender((n) => n + 1);
  const [filter, setFilterState] = useState<AudioFilter>(lastFilter);
  const setFilter = (f: AudioFilter) => {
    lastFilter = f;
    setFilterState(f);
  };

  // Selection mode for deleting several episodes (or whole anime) at once
  const [selectMode, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  // Episodes waiting for the delete confirmation sheet
  const [confirm, setConfirm] = useState<DownloadEntry[] | null>(null);
  const [deleting, setDeleting] = useState(false);

  const all = Object.values(entries);
  const busy = all.filter((e) => e.status === 'downloading' || e.status === 'queued');
  const pausedCount = all.filter((e) => e.status === 'paused').length;
  const runningCount = all.filter((e) => e.status === 'downloading').length;
  const counts = {
    all: all.length,
    sub: all.filter((e) => e.audio === 'sub').length,
    dub: all.filter((e) => e.audio === 'dub').length,
  };

  const isOpen = (animeId: number, list: DownloadEntry[]) =>
    // Folders start closed, except ones with something still downloading
    folderOpen.get(animeId) ?? list.some((e) => e.status !== 'done');
  const toggle = (animeId: number, list: DownloadEntry[]) => {
    folderOpen.set(animeId, !isOpen(animeId, list));
    refresh();
  };

  const sections = useMemo(() => {
    const byAnime = new Map<number, DownloadEntry[]>();
    for (const e of Object.values(entries)) {
      if (filter !== 'all' && e.audio !== filter) continue;
      byAnime.set(e.animeId, [...(byAnime.get(e.animeId) ?? []), e]);
    }
    return [...byAnime.values()]
      .map((list) => {
        const sorted = list.sort((a, b) => a.episode - b.episode || a.audio.localeCompare(b.audio));
        return { key: String(sorted[0].animeId), first: sorted[0], all: sorted };
      })
      .sort((a, b) => Math.max(...b.all.map((d) => d.createdAt)) - Math.max(...a.all.map((d) => d.createdAt)));
  }, [entries, filter]);

  // Only what's selected and still on screen (a download may finish deleting elsewhere)
  const shown = useMemo(() => sections.flatMap((s) => s.all), [sections]);
  const selected = shown.filter((e) => picked.has(e.id));
  // Selection ends by itself when nothing is left to select (filter emptied, all deleted)
  const selecting = selectMode && shown.length > 0;

  const startSelecting = (ids: string[]) => {
    setPicked(new Set(ids));
    setSelecting(true);
  };
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
  };
  const togglePick = (ids: string[]) =>
    setPicked((prev) => {
      const next = new Set(prev);
      const allIn = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (allIn) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  const allPicked = shown.length > 0 && selected.length === shown.length;

  // Back leaves selection mode instead of leaving the screen
  useEffect(() => {
    if (!selecting) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      stopSelecting();
      return true;
    });
    return () => sub.remove();
  }, [selecting]);

  const runDelete = async () => {
    if (!confirm) return;
    setDeleting(true);
    const list = confirm;
    await Promise.all(list.map((e) => deleteDownload(e.id)));
    setDeleting(false);
    setConfirm(null);
    stopSelecting();
    showToast(list.length === 1 ? `Deleted episode ${list[0].episode}` : `Deleted ${list.length} episodes`);
  };

  // Recomputed when entries change (a download finishes or is deleted)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const used = useMemo(() => storageUsed(), [entries]);
  const free = Paths.availableDiskSpace;
  const selectedBytes = selected.reduce((sum, e) => sum + e.bytes, 0);

  return (
    <View style={{ flex: 1, paddingTop: insets.top + space.md }}>
      {selecting ? (
        <View style={styles.headerRow}>
          <Pressable
            onPress={stopSelecting}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="Cancel selection"
            style={({ pressed }) => [styles.roundBtn, pressed && styles.roundBtnPressed]}>
            <Icon name="close" size={20} color={colors.text} />
          </Pressable>
          <Text style={[styles.h1, styles.h1Select]} accessibilityRole="header" accessibilityLiveRegion="polite">
            {selected.length} selected
          </Text>
          <Pressable
            onPress={() => setPicked(allPicked ? new Set() : new Set(shown.map((e) => e.id)))}
            accessibilityRole="button"
            style={({ pressed }) => [styles.textBtn, pressed && { opacity: 0.6 }]}>
            <Text style={styles.textBtnLabel}>{allPicked ? 'Select none' : 'Select all'}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.headerRow}>
          <Text style={[styles.h1, { flex: 1 }]} accessibilityRole="header">
            Downloads
          </Text>
          {shown.length > 0 ? (
            <Pressable
              onPress={() => startSelecting([])}
              accessibilityRole="button"
              accessibilityLabel="Select downloads to delete"
              style={({ pressed }) => [styles.textBtn, pressed && { opacity: 0.6 }]}>
              <Icon name="select" size={18} color={colors.accent} />
              <Text style={styles.textBtnLabel}>Select</Text>
            </Pressable>
          ) : null}
        </View>
      )}
      <View style={styles.storageRow}>
        <Icon name="download" size={14} color={colors.muted} />
        <Text style={styles.storage}>
          {formatBytes(used)} used · {formatBytes(free)} free
        </Text>
      </View>

      {!selecting && (busy.length > 0 || pausedCount > 0) ? (
        <View style={styles.queueRow}>
          <Text style={styles.queueText} accessibilityLiveRegion="polite">
            {busy.length > 0
              ? [runningCount ? `${runningCount} downloading` : null, busy.length - runningCount ? `${busy.length - runningCount} waiting` : null]
                  .filter(Boolean)
                  .join(' · ')
              : `${pausedCount} paused`}
          </Text>
          <Pressable
            onPress={busy.length > 0 ? pauseAll : resumeAll}
            hitSlop={6}
            accessibilityRole="button"
            style={({ pressed }) => [styles.queueBtn, pressed && { opacity: 0.6 }]}>
            <Icon name={busy.length > 0 ? 'pause' : 'play'} size={16} color={colors.accent} />
            <Text style={styles.textBtnLabel}>{busy.length > 0 ? 'Pause all' : 'Resume all'}</Text>
          </Pressable>
        </View>
      ) : null}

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

      {!alive ? null : counts.all > 0 && sections.length === 0 ? (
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
          {...LEAN_LIST}
          contentContainerStyle={{ padding: space.lg, paddingBottom: selecting ? 120 : space.xxl }}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => {
            const ids = section.all.map((e) => e.id);
            const n = ids.filter((id) => picked.has(id)).length;
            return (
              <FolderHeader
                first={section.first}
                all={section.all}
                open={section.open}
                onToggle={() => toggle(section.first.animeId, section.all)}
                selection={selecting ? (n === 0 ? 'none' : n === ids.length ? 'all' : 'some') : undefined}
                onSelect={() => togglePick(ids)}
                onLongPress={() => (selecting ? togglePick(ids) : startSelecting(ids))}
              />
            );
          }}
          renderItem={({ item, index, section }) => (
            <EpisodeCard
              entry={item}
              last={index === section.data.length - 1}
              selected={selecting ? picked.has(item.id) : undefined}
              onSelect={() => togglePick([item.id])}
              onLongPress={() => (selecting ? togglePick([item.id]) : startSelecting([item.id]))}
              onDelete={() => setConfirm([item])}
            />
          )}
          renderSectionFooter={() => <View style={{ height: space.md }} />}
        />
      )}

      {selecting ? (
        <View style={styles.selectBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.selectCount}>
              {selected.length} episode{selected.length === 1 ? '' : 's'}
            </Text>
            <Text style={styles.storage}>{selected.length ? formatBytes(selectedBytes) : 'Tap episodes or a whole anime'}</Text>
          </View>
          <Button
            label="Delete"
            icon="trash-outline"
            variant="danger"
            disabled={selected.length === 0}
            onPress={() => setConfirm(selected)}
          />
        </View>
      ) : null}

      <DeleteSheet list={confirm} busy={deleting} onConfirm={runDelete} onClose={() => !deleting && setConfirm(null)} />
    </View>
  );
}

/** Asks before anything is removed from the phone, for one episode or many. */
function DeleteSheet({
  list,
  busy,
  onConfirm,
  onClose,
}: {
  list: DownloadEntry[] | null;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  // Keep the last list while the sheet animates closed
  const [shown, setShown] = useState<DownloadEntry[]>([]);
  if (list && list !== shown) setShown(list);

  const one = shown.length === 1;
  const anime = new Set(shown.map((e) => e.animeId));
  const bytes = shown.reduce((sum, e) => sum + e.bytes, 0);
  const running = shown.filter((e) => e.status === 'downloading' || e.status === 'queued').length;
  const title = one ? `Delete episode ${shown[0].episode}?` : `Delete ${shown.length} episodes?`;
  const subtitle =
    anime.size === 1 ? `${shown[0]?.animeTitle ?? ''}${one ? ` · ${shown[0].audio.toUpperCase()}` : ''}` : `From ${anime.size} anime`;

  return (
    <BottomSheet visible={!!list} title={title} subtitle={subtitle} onClose={onClose}>
      <View style={{ gap: space.md }}>
        <Text style={styles.sheetText}>
          {bytes > 0 ? `This frees ${formatBytes(bytes)}. ` : ''}
          {running ? `${running === 1 ? 'A download in progress' : `${running} downloads in progress`} will stop. ` : ''}
          You can download {one ? 'it' : 'them'} again later.
        </Text>
        <Button label={busy ? 'Deleting…' : 'Delete'} icon="trash-outline" variant="danger" disabled={busy} onPress={onConfirm} />
        <Button label="Cancel" variant="ghost" disabled={busy} onPress={onClose} />
      </View>
    </BottomSheet>
  );
}

function Checkbox({ state }: { state: 'all' | 'some' | 'none' }) {
  return (
    <Icon
      name={state === 'all' ? 'checkmark-circle' : state === 'some' ? 'minus-circle' : 'circle'}
      size={28}
      color={state === 'none' ? colors.muted : colors.accent}
    />
  );
}

function FolderHeader({
  first,
  all,
  open,
  onToggle,
  selection,
  onSelect,
  onLongPress,
}: {
  first: DownloadEntry;
  all: DownloadEntry[];
  open: boolean;
  onToggle: () => void;
  /** Set while selecting: how many of this anime's episodes are picked */
  selection?: 'all' | 'some' | 'none';
  onSelect: () => void;
  onLongPress: () => void;
}) {
  const active = all.filter((e) => e.status !== 'done').length;
  const size = all.reduce((sum, e) => sum + e.bytes, 0);
  const selecting = selection !== undefined;
  return (
    <View style={[styles.folder, open && styles.folderOpen]}>
      <Pressable
        onPress={
          selecting
            ? onSelect
            : () => router.push({ pathname: '/anime/[id]', params: { id: String(first.animeId), from: 'downloads' } })
        }
        onLongPress={onLongPress}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: selection === 'all' ? true : selection === 'some' ? 'mixed' : false } : undefined}
        accessibilityLabel={
          selecting
            ? `Select all ${all.length} episodes of ${first.animeTitle}`
            : `Open ${first.animeTitle}, ${all.length} downloaded episodes`
        }
        accessibilityHint={selecting ? undefined : 'Long press to select for deleting'}
        style={({ pressed }) => [styles.folderMain, pressed && { opacity: 0.7 }]}>
        {selecting ? <Checkbox state={selection} /> : null}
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

function EpisodeCard({
  entry: settledEntry,
  last,
  selected,
  onSelect,
  onLongPress,
  onDelete,
}: {
  entry: DownloadEntry;
  last: boolean;
  /** Set while selecting */
  selected?: boolean;
  onSelect: () => void;
  onLongPress: () => void;
  onDelete: () => void;
}) {
  // The list redraws only when downloads start or finish; this row follows its own progress
  const entry = useDownloads((s) => s.entries[settledEntry.id]) ?? settledEntry;
  const live = useDownloads((s) => s.live[entry.id] ?? null);
  const pct = live?.progress ?? (entry.total > 0 ? entry.done / entry.total : 0);
  const done = entry.status === 'done';
  const selecting = selected !== undefined;
  const preparing = entry.status === 'downloading' && (live?.phase === 'preparing' || entry.total === 0);
  const play = () => openEpisode({ animeId: entry.animeId, episode: entry.episode, audio: entry.audio });

  const detail = done
    ? null
    : entry.status === 'downloading'
      ? preparing
        ? 'Preparing… finding a server'
        : live?.busy
          ? `${Math.floor(pct * 100)}% · Server busy, resuming shortly`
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
      onPress={selecting ? onSelect : done ? play : undefined}
      onLongPress={onLongPress}
      accessibilityRole={selecting ? 'checkbox' : done ? 'button' : undefined}
      accessibilityState={selecting ? { checked: selected } : undefined}
      accessibilityLabel={
        selecting || done ? `${selecting ? 'Select' : 'Play'} episode ${entry.episode}, ${entry.episodeTitle}` : undefined
      }
      accessibilityHint={selecting ? undefined : 'Long press to select for deleting'}
      style={({ pressed }) => [
        styles.card,
        last && styles.cardLast,
        selected && { backgroundColor: colors.accentSoft },
        pressed && { backgroundColor: colors.surfaceAlt },
      ]}>
      {selecting ? <Checkbox state={selected ? 'all' : 'none'} /> : null}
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

      {selecting ? null : (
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
      )}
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
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, minHeight: 44 },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: space.lg,
    marginTop: space.md,
  },
  queueText: { color: colors.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
  queueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
  },
  h1: { color: colors.text, ...font.largeTitle },
  h1Select: { flex: 1, fontSize: 22, fontVariant: ['tabular-nums'] },
  textBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: space.sm },
  textBtnLabel: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  selectBar: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    bottom: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    paddingLeft: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow.card,
    ...continuous,
  },
  selectCount: { color: colors.text, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  sheetText: { color: colors.muted, fontSize: 14, lineHeight: 20 },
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
