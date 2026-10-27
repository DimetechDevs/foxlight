import { ReactNode } from 'react';
import { Pressable, PressableProps, StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';

const SPRING = { damping: 18, stiffness: 320, mass: 0.6 };

/**
 * iOS-style press: the card sinks slightly on touch and springs back (interruptible).
 * With reduced motion it dims instead of scaling.
 */
export function PressableScale({
  children,
  style,
  pressedScale = 0.96,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  pressedScale?: number;
}) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }], opacity: opacity.get() }));

  return (
    <Pressable
      {...props}
      onPressIn={(e) => {
        if (reduceMotion) opacity.set(0.7);
        else scale.set(withSpring(pressedScale, SPRING));
        props.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (reduceMotion) opacity.set(1);
        else scale.set(withSpring(1, SPRING));
        props.onPressOut?.(e);
      }}>
      <Animated.View style={[style, animated]}>{children}</Animated.View>
    </Pressable>
  );
}
