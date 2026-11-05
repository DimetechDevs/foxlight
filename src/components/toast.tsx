import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSyncExternalStore } from 'react';

import { colors, radius, space } from '@/lib/theme';

interface ToastState {
  id: number;
  message: string;
  action?: { label: string; onPress: () => void };
}

let current: ToastState | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function set(next: ToastState | null) {
  current = next;
  listeners.forEach((l) => l());
}

export function dismissToast() {
  if (timer) clearTimeout(timer);
  timer = null;
  set(null);
}

/** Shows a single toast (replacing any current one). Toasts with an action stay up longer. */
export function showToast(message: string, action?: ToastState['action'], durationMs = action ? 7000 : 3000) {
  if (timer) clearTimeout(timer);
  set({ id: nextId++, message, action });
  AccessibilityInfo.announceForAccessibility(action ? `${message}. ${action.label} available.` : message);
  timer = setTimeout(dismissToast, durationMs);
}

/** Bottom offset so the toast clears the tab bar on tab screens. */
export function ToastHost({ bottomOffset = 64 }: { bottomOffset?: number }) {
  const toast = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  const insets = useSafeAreaInsets();
  if (!toast) return null;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + bottomOffset }]}>
      <Animated.View
        key={toast.id}
        entering={FadeInDown.springify().damping(18).reduceMotion(ReduceMotion.System)}
        exiting={FadeOutDown.duration(150).reduceMotion(ReduceMotion.System)}
        accessibilityLiveRegion="polite"
        style={styles.toast}>
        <Text style={styles.text} numberOfLines={2}>
          {toast.message}
        </Text>
        {toast.action ? (
          <Pressable
            hitSlop={12}
            accessibilityRole="button"
            onPress={() => {
              toast.action!.onPress();
              dismissToast();
            }}
            style={styles.action}>
            <Text style={styles.actionText}>{toast.action.label}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.lg, right: space.lg, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 48,
    maxWidth: 520,
    width: '100%',
    paddingLeft: space.lg + 4,
    paddingRight: space.sm,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(44,44,48,0.97)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
    elevation: 6,
  },
  text: { flex: 1, color: colors.text, fontSize: 14 },
  action: { paddingHorizontal: space.md, height: 40, justifyContent: 'center' },
  actionText: { color: colors.accent, fontSize: 15, fontWeight: '600' },
});
