import { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { Icon, IconName } from '@/components/icon';
import { colors, font, radius, space } from '@/lib/theme';

export function Loading({ label }: { label?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.accent} size="large" />
      {label ? <Text style={styles.muted}>{label}</Text> : null}
    </View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.center}>
      <Icon name="cloud-offline-outline" size={36} color={colors.muted} />
      <Text style={[styles.muted, { textAlign: 'center' }]}>{message}</Text>
      {onRetry ? <Button label="Try again" icon="refresh" onPress={onRetry} variant="ghost" /> : null}
    </View>
  );
}

export function Empty({ icon, title, hint }: { icon: IconName; title: string; hint?: string }) {
  return (
    <View style={styles.center}>
      <Icon name={icon} size={40} color={colors.border} />
      <Text style={styles.title}>{title}</Text>
      {hint ? <Text style={[styles.muted, { textAlign: 'center' }]}>{hint}</Text> : null}
    </View>
  );
}

export function Button({
  label,
  icon,
  onPress,
  variant = 'primary',
  disabled,
  style,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const primary = variant === 'primary';
  const danger = variant === 'danger';
  // Prominent = accent capsule with a black label (white fails contrast on orange); secondary = tinted fill with accent text
  const fg = primary ? '#000' : danger ? '#fff' : colors.accent;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: primary ? colors.accent : danger ? colors.danger : colors.fill },
        (pressed || disabled) && { opacity: 0.6 },
        style,
      ]}>
      {icon ? <Icon name={icon} size={18} color={fg} /> : null}
      <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      // Selected filters are monochrome so the accent stays reserved for actions
      style={[styles.chip, active && { backgroundColor: colors.text }]}>
      <Text style={[styles.chipText, active && { color: '#000' }]}>{label}</Text>
    </Pressable>
  );
}

export function SectionTitle({ children, right, gutter = space.lg }: { children: ReactNode; right?: ReactNode; gutter?: number }) {
  return (
    <View style={[styles.sectionRow, { paddingHorizontal: gutter }]}>
      <Text style={styles.section}>{children}</Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  muted: { color: colors.muted, fontSize: 14 },
  title: { color: colors.text, ...font.headline },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    minHeight: 44,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
  },
  buttonText: { ...font.subhead, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  chip: {
    paddingHorizontal: space.md,
    height: 36,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.fill,
  },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.md,
    marginBottom: space.xs,
  },
  section: { color: colors.text, ...font.title3, flexShrink: 1 },
});
