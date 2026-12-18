import ArrowRight01Icon from '@hugeicons/core-free-icons/ArrowRight01Icon';
import ArrowUpRight01Icon from '@hugeicons/core-free-icons/ArrowUpRight01Icon';
import CleanIcon from '@hugeicons/core-free-icons/CleanIcon';
import Database01Icon from '@hugeicons/core-free-icons/Database01Icon';
import Download02Icon from '@hugeicons/core-free-icons/Download02Icon';
import DownloadCircle01Icon from '@hugeicons/core-free-icons/DownloadCircle01Icon';
import FastForwardIcon from '@hugeicons/core-free-icons/FastForwardIcon';
import GithubIcon from '@hugeicons/core-free-icons/GithubIcon';
import GlobeIcon from '@hugeicons/core-free-icons/GlobeIcon';
import HdIcon from '@hugeicons/core-free-icons/HdIcon';
import HeadphonesIcon from '@hugeicons/core-free-icons/HeadphonesIcon';
import HistoryIcon from '@hugeicons/core-free-icons/HistoryIcon';
import InformationCircleIcon from '@hugeicons/core-free-icons/InformationCircleIcon';
import LockKeyholeIcon from '@hugeicons/core-free-icons/LockKeyholeIcon';
import Mail01Icon from '@hugeicons/core-free-icons/Mail01Icon';
import Playlist01Icon from '@hugeicons/core-free-icons/Playlist01Icon';
import Plug01Icon from '@hugeicons/core-free-icons/Plug01Icon';
import RefreshCwIcon from '@hugeicons/core-free-icons/RefreshCwIcon';
import ServerStack01Icon from '@hugeicons/core-free-icons/ServerStack01Icon';
import SparklesIcon from '@hugeicons/core-free-icons/SparklesIcon';
import SubtitleIcon from '@hugeicons/core-free-icons/SubtitleIcon';
import Wifi01Icon from '@hugeicons/core-free-icons/Wifi01Icon';
import { HugeiconsIcon } from '@hugeicons/react-native';
import { Children, Fragment, isValidElement, ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, IconName } from '@/components/icon';
import { colors, radius, space } from '@/lib/theme';

const continuous = Platform.OS === 'ios' ? ({ borderCurve: 'continuous' } as const) : null;

const SETTINGS_ICONS: Partial<Record<IconName, typeof ServerStack01Icon>> = {
  'server': ServerStack01Icon,
  'lock-outline': LockKeyholeIcon,
  'website': GlobeIcon,
  'headphones': HeadphonesIcon,
  'subtitles': SubtitleIcon,
  'hd': HdIcon,
  'fast-forward': FastForwardIcon,
  'playlist-play': Playlist01Icon,
  'download-outline': Download02Icon,
  'wifi-outline': Wifi01Icon,
  'sparkle': SparklesIcon,
  'plugs': Plug01Icon,
  'database': Database01Icon,
  'history': HistoryIcon,
  'broom': CleanIcon,
  'info': InformationCircleIcon,
  'arrow-down-circle-outline': DownloadCircle01Icon,
  'refresh': RefreshCwIcon,
  'email': Mail01Icon,
  'github': GithubIcon,
  'chevron-forward': ArrowRight01Icon,
  'external': ArrowUpRight01Icon,
};

function RowGlyph({ icon, color, size }: { icon: IconName; color: string; size: number }) {
  const glyph = SETTINGS_ICONS[icon];
  return glyph ? <HugeiconsIcon icon={glyph} color={color} size={size} strokeWidth={1.8} />
    : <Icon name={icon} color={color} size={size} />;
}

/** A titled, rounded group of rows with hairline dividers between them */
export function Section({ title, tint = colors.accent, footer, children }: { title: string; tint?: string; footer?: string; children: ReactNode }) {
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <View style={[styles.sectionDot, { backgroundColor: tint }]} />
        <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      </View>
      <View style={styles.group}>
        {rows.map((row, i) => (
          <Fragment key={isValidElement(row) ? row.key ?? i : i}>
            {i > 0 ? <View style={styles.divider} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
      {footer ? <Text style={styles.footer}>{footer}</Text> : null}
    </View>
  );
}

export function IconTile({ icon, tint }: { icon: IconName; tint: string }) {
  return (
    <View style={[styles.tile, { backgroundColor: `${tint}24` }]}>
      <RowGlyph icon={icon} size={19} color={tint} />
    </View>
  );
}

export function SettingRow({
  icon,
  tint,
  title,
  subtitle,
  subtitleColor,
  value,
  valueLabel,
  action,
  danger,
  external,
  busy,
  onPress,
}: {
  icon: IconName;
  tint: string;
  title: string;
  subtitle?: string;
  subtitleColor?: string;
  value?: string;
  /** Spoken instead of `value` (e.g. for a masked address) */
  valueLabel?: string;
  /** Trailing text button instead of a chevron */
  action?: string;
  danger?: boolean;
  external?: boolean;
  busy?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress || busy}
      accessibilityRole={onPress ? (external ? 'link' : 'button') : 'text'}
      accessibilityState={busy ? { busy: true, disabled: true } : undefined}
      accessibilityLabel={[title, valueLabel ?? value, subtitle].filter(Boolean).join(', ')}
      accessibilityHint={external ? 'Opens outside the app' : undefined}
      accessibilityLiveRegion={subtitleColor ? 'polite' : undefined}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      <IconTile icon={icon} tint={tint} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, danger && { color: colors.danger }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.rowSub, subtitleColor ? { color: subtitleColor } : null]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {busy ? (
        <ActivityIndicator size="small" color={tint} />
      ) : action ? (
        <Text style={styles.action}>{action}</Text>
      ) : external ? (
        <RowGlyph icon="external" size={16} color={colors.muted} />
      ) : onPress && !danger ? (
        <RowGlyph icon="chevron-forward" size={16} color={colors.muted} />
      ) : null}
    </Pressable>
  );
}

export const settingsListStyles = StyleSheet.create({
  section: { marginBottom: space.xl },
  sectionHeader: { minHeight: 32, paddingHorizontal: space.xs, flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.xs },
  sectionDot: { width: 7, height: 7, borderRadius: 4 },
  sectionTitle: {
    color: colors.muted,
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  group: {
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    overflow: 'hidden',
    ...continuous,
  },
  footer: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: space.sm, marginHorizontal: space.xs },
  // Starts after the icon tile, like native grouped lists
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: space.xs + 36 + space.md },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
    paddingVertical: space.sm,
    paddingHorizontal: space.xs,
    borderRadius: radius.md,
  },
  rowPressed: { backgroundColor: colors.surfaceAlt },
  tile: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: colors.text, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  rowSub: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
  value: { maxWidth: '42%', color: colors.muted, textAlign: 'right', fontSize: 13, fontVariant: ['tabular-nums'] },
  action: { color: colors.accent, fontSize: 14, fontWeight: '700' },

});
const styles = settingsListStyles;
