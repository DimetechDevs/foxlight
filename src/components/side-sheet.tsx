import { ReactNode, useEffect } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { PlayerIcon } from '@/components/player-icon';
import { colors, font, radius, space } from '@/lib/theme';

const SPRING = { damping: 22, stiffness: 240, mass: 0.8 };
const DISMISS_DISTANCE = 90;
const DISMISS_VELOCITY = 800;

/**
 * Right-hand panel for the landscape player. Follows the finger when dragged right and
 * closes on distance or a flick; springs (interruptible) everywhere else.
 */
export function SideSheet({
  visible,
  title,
  subtitle,
  onClose,
  scroll = true,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  /** Wrap children in a ScrollView; pass false when children is already a list */
  scroll?: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth - space.lg, Math.max(320, windowWidth * 0.48), 420) + insets.right;
  const panelWidth = Math.min(width, windowWidth);
  const reduceMotion = useReducedMotion();
  const x = useSharedValue(panelWidth);

  useEffect(() => {
    if (visible) x.set(reduceMotion ? 0 : withSpring(0, SPRING));
    else x.set(panelWidth);
  }, [visible, reduceMotion, panelWidth, x]);

  const pan = usePanGesture({
    activeOffsetX: 12, // only rightward drags; vertical drags stay with the list
    failOffsetY: [-14, 14],
    onUpdate: (e) => {
      'worklet';
      x.set(Math.max(0, e.translationX));
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationX > DISMISS_DISTANCE || e.velocityX > DISMISS_VELOCITY) {
        if (reduceMotion) {
          x.set(panelWidth);
          scheduleOnRN(onClose);
        } else {
          x.set(
            withTiming(panelWidth, { duration: 160 }, (finished) => {
              if (finished) scheduleOnRN(onClose);
            }),
          );
        }
      } else {
        x.set(reduceMotion ? 0 : withSpring(0, { ...SPRING, velocity: e.velocityX }));
      }
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - x.get() / panelWidth) }));

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} supportedOrientations={['landscape']}>
      {/* Modals render in their own window on Android, so they need their own gesture root */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} importantForAccessibility="no" />
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View accessibilityViewIsModal style={[styles.sheet, { width: panelWidth, paddingTop: insets.top, paddingRight: insets.right, paddingBottom: insets.bottom }, sheetStyle]}>
            <View style={styles.header}>
              <View style={styles.heading}>
                <Text accessibilityRole="header" style={styles.title}>{title}</Text>
                {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
              </View>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={`Close ${title.toLowerCase()}`}
                style={({ pressed }) => [styles.close, pressed && styles.closePressed]}>
                <PlayerIcon name="close" size={20} color={colors.text} />
              </Pressable>
            </View>
            {scroll ? <ScrollView style={styles.content} contentContainerStyle={styles.scrollContent}>{children}</ScrollView> : <View style={styles.content}>{children}</View>}
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderBottomLeftRadius: radius.xl,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg,
    paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  heading: { flex: 1, gap: 2 },
  title: { color: colors.text, ...font.title2 },
  subtitle: { color: colors.muted, ...font.footnote },
  close: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  closePressed: { backgroundColor: colors.surfaceAlt },
  content: { flex: 1 },
  scrollContent: { padding: space.md, paddingBottom: space.lg },
});
