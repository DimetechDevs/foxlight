import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { showToast } from '@/components/toast';
import { downloadId, pauseDownload, resumeDownload, useDownloads } from '@/lib/downloads';
import { AudioPref } from '@/lib/settings';
import { colors } from '@/lib/theme';

export interface DownloadTarget {
  animeId: number;
  animeTitle: string;
  cover: string;
  episode: number;
  episodeTitle: string;
  episodeImage?: string;
  audio: AudioPref;
  provider?: string;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(0, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/**
 * Download state + action for one episode. Starting a download goes through `onRequest`,
 * which asks for the quality; pause, resume and retry happen right here.
 */
export function DownloadButton({ target, onRequest }: { target: DownloadTarget; onRequest: () => void }) {
  const id = downloadId(target.animeId, target.episode, target.audio);
  const entry = useDownloads((s) => s.entries[id]);
  const status = entry?.status;
  const live = useDownloads((s) => s.live[id]);
  const pct = live?.progress != null ? Math.floor(live.progress * 100) : entry && entry.total > 0 ? Math.floor((entry.done / entry.total) * 100) : 0;
  const preparing = status === 'downloading' && (entry?.total ?? 0) === 0;

  const onPress = () => {
    if (!entry) onRequest();
    else if (status === 'error') {
      resumeDownload(id);
      showToast(`Retrying episode ${target.episode}`);
    } else if (status === 'downloading' || status === 'queued') pauseDownload(id);
    else if (status === 'paused') resumeDownload(id);
    else if (status === 'done') showToast('Downloaded. Manage it in the Downloads tab.');
  };

  const label =
    status === 'done'
      ? `Episode ${target.episode} downloaded`
      : status === 'downloading'
        ? preparing
          ? `Preparing episode ${target.episode} download. Tap to pause`
          : `Downloading episode ${target.episode}, ${pct} percent. Tap to pause`
        : status === 'queued'
          ? `Episode ${target.episode} queued. Tap to pause`
          : status === 'paused'
            ? `Episode ${target.episode} paused. Tap to resume`
            : status === 'error'
              ? `Episode ${target.episode} download failed. Tap to retry`
              : `Download episode ${target.episode}`;

  return (
    <Pressable onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={label} style={styles.btn}>
      {status === 'downloading' ? (
        <View style={styles.ring}>
          <Text style={styles.pct}>{preparing ? '…' : pct}</Text>
        </View>
      ) : (
        <Icon
          name={
            status === 'done'
              ? 'checkmark-circle'
              : status === 'queued'
                ? 'time-outline'
                : status === 'paused'
                  ? 'pause-circle-outline'
                  : status === 'error'
                    ? 'alert-circle-outline'
                    : 'arrow-down-circle-outline'
          }
          size={26}
          color={status === 'done' ? colors.accent : status === 'error' ? colors.danger : colors.muted}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  ring: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pct: { color: colors.accent, fontSize: 9, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
