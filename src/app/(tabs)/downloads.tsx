import { Image } from 'expo-image';
import { Paths } from 'expo-file-system';
import { useMemo } from 'react';
import { Alert, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, IconName } from '@/components/icon';
import { openEpisode } from '@/components/continue-watching';
import { formatBytes } from '@/components/download-button';
import { Empty } from '@/components/ui';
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

export default function DownloadsScreen() {
  const insets = useSafeAreaInsets();
  const entries = useDownloads((s) => s.entries);
  const blocked = useDownloads((s) => s.blocked);

  const sections = useMemo(() => {
    const byAnime = new Map<number, DownloadEntry[]>();
    for (const e of Object.values(entries)) {
      byAnime.set(e.animeId, [...(byAnime.get(e.animeId) ?? []), e]);
    }
    return [...byAnime.values()]
      .map((list) => {
        const data = list.sort((a, b) => a.episode - b.episode || a.audio.localeCompare(b.audio));
        return { key: String(data[0].animeId), first: data[0], data };
      })
      .sort((a, b) => Math.max(...b.data.map((d) => d.createdAt)) - Math.max(...a.data.map((d) => d.createdAt)));
  }, [entries]);

  // Recomputed when entries change (a download finishes or is deleted)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const used = useMemo(() => storageUsed(), [entries]);
  const free = Paths.availableDiskSpace;

  return (
    <View style={{ flex: 1, paddingTop: insets.top + space.md }}>
      <Text style={styles.h1}>Downloads</Text>
      <Text style={styles.storage}>
        {formatBytes(used)} used · {formatBytes(free)} free
      </Text>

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

      {sections.length === 0 ? (
        <Empty
          icon="download-outline"
          title="No downloads yet"
          hint="Tap the download icon next to any episode. Downloads play offline, only inside Foxlight."
        />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(e) => e.id}
          contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl }}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <View style={styles.header}>
              <Image source={section.first.coverFile || section.first.cover} style={styles.cover} contentFit="cover" />
              <View style={{ flex: 1 }}>
                <Text style={styles.animeTitle} numberOfLines={2}>
                  {section.first.animeTitle}
                </Text>
                <Text style={styles.meta}>
                  {section.data.length} episode{section.data.length === 1 ? '' : 's'} ·{' '}
                  {formatBytes(section.data.reduce((sum, e) => sum + e.bytes, 0))}
                </Text>
              </View>
            </View>
          )}
          renderItem={({ item }) => <Row entry={item} />}
          SectionSeparatorComponent={() => <View style={{ height: space.sm }} />}
        />
      )}
    </View>
  );
}

function Row({ entry }: { entry: DownloadEntry }) {
  const live = useDownloads((s) => (s.live?.id === entry.id ? s.live : null));
  const pct = entry.total > 0 ? entry.done / entry.total : 0;
  const done = entry.status === 'done';

  const confirmDelete = () =>
    Alert.alert(
      'Delete download?',
      `Episode ${entry.episode} of ${entry.animeTitle} will be removed from this phone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteDownload(entry.id) },
      ],
    );

  const statusText =
    entry.status === 'done'
      ? `${formatBytes(entry.bytes)}${entry.quality ? ` · ${entry.quality}p` : ''}`
      : entry.status === 'downloading'
        ? live?.phase === 'preparing' || entry.total === 0
          ? 'Preparing… finding a server and reading the playlist'
          : [
              `${Math.floor(pct * 100)}%`,
              formatBytes(entry.bytes),
              live && live.speed > 0 ? formatSpeed(live.speed) : null,
              live?.eta != null ? formatEta(live.eta) : null,
            ]
              .filter(Boolean)
              .join(' · ')
        : entry.status === 'queued'
          ? 'Queued'
          : entry.status === 'paused'
            ? `Paused · ${Math.floor(pct * 100)}%`
            : `Failed: ${entry.error ?? 'unknown error'}`;

  return (
    <Pressable
      onPress={() => done && openEpisode({ animeId: entry.animeId, episode: entry.episode, audio: entry.audio })}
      disabled={!done}
      accessibilityRole={done ? 'button' : undefined}
      accessibilityLabel={done ? `Play episode ${entry.episode}` : undefined}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={styles.epTitle} numberOfLines={1}>
          {entry.episode}. {entry.episodeTitle} <Text style={styles.audio}>{entry.audio.toUpperCase()}</Text>
        </Text>
        <Text style={[styles.status, entry.status === 'error' && { color: colors.danger }]} numberOfLines={2}>
          {statusText}
        </Text>
        {!done && entry.status !== 'error' ? (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${pct * 100}%` }]} />
          </View>
        ) : null}
      </View>

      {done ? (
        <Icon name="play-circle" size={30} color={colors.accent} />
      ) : entry.status === 'error' || entry.status === 'paused' ? (
        <IconAction
          name={entry.status === 'error' ? 'refresh' : 'play'}
          label={entry.status === 'error' ? 'Retry download' : 'Resume download'}
          onPress={() => resumeDownload(entry.id)}
        />
      ) : (
        <IconAction name="pause" label="Pause download" onPress={() => pauseDownload(entry.id)} />
      )}
      <IconAction name="trash-outline" label="Delete download" onPress={confirmDelete} />
    </Pressable>
  );
}

function IconAction({
  name,
  label,
  onPress,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} hitSlop={2} accessibilityRole="button" accessibilityLabel={label} style={styles.action}>
      <Icon name={name} size={20} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  h1: { color: colors.text, fontSize: 28, fontWeight: '800', paddingHorizontal: space.lg },
  storage: { color: colors.muted, fontSize: 13, paddingHorizontal: space.lg, marginTop: 2, fontVariant: ['tabular-nums'] },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    margin: space.lg,
    marginBottom: 0,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  bannerText: { flex: 1, color: colors.text, fontSize: 13 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.lg, marginBottom: space.sm },
  cover: { width: 48, height: 68, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  animeTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2, fontVariant: ['tabular-nums'] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    padding: space.md,
    paddingRight: space.xs,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    marginBottom: space.sm,
  },
  epTitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
  audio: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  status: { color: colors.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.accent },
  action: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
