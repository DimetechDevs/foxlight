import { ReactNode, useEffect } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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

import { Icon } from '@/components/icon';
import { colors, space } from '@/lib/theme';

const WIDTH = 340;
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
  onClose,
  scroll = true,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  /** Wrap children in a ScrollView; pass false when children is already a list */
  scroll?: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const x = useSharedValue(WIDTH);

  useEffect(() => {
    if (visible) x.set(reduceMotion ? 0 : withSpring(0, SPRING));
    else x.set(WIDTH);
  }, [visible, reduceMotion, x]);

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
          x.set(WIDTH);
          scheduleOnRN(onClose);
        } else {
          x.set(
            withTiming(WIDTH, { duration: 160 }, (finished) => {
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
  const backdropStyle = useAnimatedStyle(() => ({ opacity: 1 - x.get() / WIDTH }));

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} supportedOrientations={['landscape']}>
      {/* Modals render in their own window on Android, so they need their own gesture root */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close panel" />
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View style={[styles.sheet, { paddingRight: insets.right + space.md }, sheetStyle]}>
            <View style={styles.header}>
              <Text style={styles.title}>{title}</Text>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={styles.close}>
                <Icon name="close" size={22} color={colors.text} />
              </Pressable>
            </View>
            {scroll ? <ScrollView style={{ flex: 1 }}>{children}</ScrollView> : <View style={{ flex: 1 }}>{children}</View>}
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
    width: WIDTH,
    backgroundColor: colors.surface,
    paddingTop: space.md,
    paddingLeft: space.md,
  },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: space.sm },
  title: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '800', paddingHorizontal: space.sm },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
