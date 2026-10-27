import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { BottomSheet } from '@/components/bottom-sheet';
import { formatBytes } from '@/components/download-button';
import { Skeleton } from '@/components/skeleton';
import { Button } from '@/components/ui';
import { QualityOption } from '@/lib/qualities';
import { colors, radius, space } from '@/lib/theme';

/** Lets the user pick a download quality from what the servers actually offer. */
export function QualitySheet({
  visible,
  title,
  subtitle,
  loading,
  error,
  options,
  onRetry,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  loading: boolean;
  error: boolean;
  options: QualityOption[];
  onRetry: () => void;
  onPick: (option: QualityOption) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} title={title} subtitle={subtitle} onClose={onClose}>
      {loading ? (
        <View accessibilityLabel="Checking servers for available qualities" style={{ gap: space.sm }}>
          <Text style={styles.note}>Checking every server for available qualities…</Text>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width="100%" height={64} radius={radius.md} />
          ))}
        </View>
      ) : error || options.length === 0 ? (
        <View style={{ gap: space.md, paddingVertical: space.md }}>
          <Text style={styles.note}>
            {error ? 'Could not check the servers.' : 'No server offers a downloadable stream for this episode right now.'}
          </Text>
          <Button label="Try again" icon="refresh" variant="ghost" onPress={onRetry} />
        </View>
      ) : (
        <View style={{ gap: space.sm }}>
          {options.map((o) => (
            <Pressable
              key={o.quality}
              onPress={() => onPick(o)}
              accessibilityRole="button"
              accessibilityLabel={`${o.quality}p${o.estimatedBytes ? `, about ${formatBytes(o.estimatedBytes)}` : ''}, from ${o.providers.join(', ')}`}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceAlt }]}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{o.quality}p</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>
                  {o.quality >= 1080 ? 'Full HD' : o.quality >= 720 ? 'HD' : o.quality >= 480 ? 'SD' : 'Data saver'}
                  {o.estimatedBytes ? <Text style={styles.size}>{`  ~${formatBytes(o.estimatedBytes)}`}</Text> : null}
                </Text>
                <Text style={styles.servers} numberOfLines={1}>
                  {o.providers.join(' · ')}
                </Text>
              </View>
              <Icon name="download-outline" size={22} color={colors.accent} />
            </Pressable>
          ))}
        </View>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  note: { color: colors.muted, fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 64,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  badge: { minWidth: 64, paddingVertical: 6, borderRadius: radius.sm, backgroundColor: colors.accentSoft, alignItems: 'center' },
  badgeText: { color: colors.accent, fontWeight: '800', fontSize: 14, fontVariant: ['tabular-nums'] },
  label: { color: colors.text, fontSize: 15, fontWeight: '700' },
  size: { color: colors.muted, fontWeight: '600', fontVariant: ['tabular-nums'] },
  servers: { color: colors.muted, fontSize: 12, marginTop: 2, textTransform: 'capitalize' },
});
