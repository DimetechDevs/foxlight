import { ReactNode, useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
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
import { colors, font, space } from '@/lib/theme';

const SPRING = { damping: 24, stiffness: 260, mass: 0.8 };

/** Portrait bottom sheet: follows the finger down, closes on distance or a flick. */
export function BottomSheet({
  visible,
  title,
  subtitle,
  onClose,
  scrollable = false,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  scrollable?: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const y = useSharedValue(height);

  useEffect(() => {
    if (visible) y.set(reduceMotion ? 0 : withSpring(0, SPRING));
    else y.set(height);
  }, [visible, reduceMotion, height, y]);

  const pan = usePanGesture({
    activeOffsetY: 10,
    failOffsetX: [-20, 20],
    onUpdate: (e) => {
      'worklet';
      y.set(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > 120 || e.velocityY > 900) {
        if (reduceMotion) {
          y.set(height);
          scheduleOnRN(onClose);
        } else {
          y.set(
            withTiming(height, { duration: 180 }, (finished) => {
              if (finished) scheduleOnRN(onClose);
            }),
          );
        }
      } else {
        y.set(reduceMotion ? 0 : withSpring(0, { ...SPRING, velocity: e.velocityY }));
      }
    },
  });

  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  const backdrop = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - y.get() / 400) }));

  const header = (
    <View>
      <View style={styles.handle} />
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
          <View style={styles.closeDisc}>
            <Icon name="close" size={18} color={colors.muted} />
          </View>
        </Pressable>
      </View>
    </View>
  );
  const panel = (
    <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }, sheet]}>
      {scrollable ? <GestureDetector gesture={pan}>{header}</GestureDetector> : header}
      {children}
    </Animated.View>
  );

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[styles.backdrop, backdrop]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        </Animated.View>
        {scrollable ? panel : <GestureDetector gesture={pan}>{panel}</GestureDetector>}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '80%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderCurve: 'continuous',
    borderTopRightRadius: 28,
    paddingHorizontal: space.lg,
  },
  handle: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: 'rgba(235,235,245,0.3)', marginVertical: space.sm },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: space.md },
  title: { color: colors.text, ...font.headline },
  subtitle: { color: colors.muted, ...font.footnote, marginTop: 2 },
  closeDisc: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
