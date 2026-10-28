import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { formatBytes } from '@/components/download-button';
import { Icon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { showToast } from '@/components/toast';
import { installedVersion, openUpdateSite, useDismissedUpdate, useUpdateCheck } from '@/lib/updates';
import { colors, radius, space } from '@/lib/theme';

const continuous = Platform.OS === 'ios' ? ({ borderCurve: 'continuous' } as const) : null;

/** Card on Home when the download page has a newer build; closing it hides that version for good */
export function UpdateBanner() {
  const update = useUpdateCheck();
  const { dismissed, dismiss } = useDismissedUpdate();
  // `dismissed` is undefined until storage is read, so a closed banner never flashes back
  if (!update.available || !update.latest || dismissed === undefined || dismissed === update.latest) return null;
  const latest = update.latest;
  const size = update.data?.bytes ? ` · ${formatBytes(update.data.bytes)}` : '';

  return (
    <Animated.View
      entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)}
      exiting={FadeOut.duration(160).reduceMotion(ReduceMotion.System)}
      style={[styles.card, continuous]}
      accessibilityRole="summary"
      accessibilityLabel={`Foxlight ${latest} is available. You have ${installedVersion}.`}>
      <View style={styles.iconTile}>
        <Icon name="arrow-down-circle-outline" size={22} color={colors.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Update available</Text>
        <Text style={styles.sub} numberOfLines={1}>
          v{installedVersion} → v{latest}
          {size}
        </Text>
      </View>
      <PressableScale
        style={styles.cta}
        accessibilityRole="link"
        accessibilityLabel={`Get Foxlight ${latest} from the download page`}
        onPress={() => openUpdateSite().catch(() => showToast('Could not open the download page'))}>
        <Text style={styles.ctaText}>Get it</Text>
      </PressableScale>
      <Pressable
        hitSlop={8}
        style={styles.close}
        accessibilityRole="button"
        accessibilityLabel="Hide this update"
        onPress={() => dismiss(latest)}>
        <Icon name="close" size={16} color={colors.muted} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: space.lg,
    marginBottom: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingLeft: space.md,
    paddingRight: space.xs,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  sub: { color: colors.muted, fontSize: 13, marginTop: 2, fontVariant: ['tabular-nums'] },
  cta: {
    height: 36,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: { color: '#111', fontWeight: '800', fontSize: 14 },
  close: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
});
