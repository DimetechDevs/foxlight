import { useEffect, useState } from 'react';
import { Dimensions, DimensionValue, StyleProp, View, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { colors, radius as radii, space } from '@/lib/theme';

/** True only once `active` has stayed true for `delay` ms, so fast loads never flash a skeleton. */
export function useDelayed(active: boolean, delay = 300) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setShown(true), delay);
    return () => {
      clearTimeout(t);
      setShown(false);
    };
  }, [active, delay]);
  return active && shown;
}

export function Skeleton({
  width,
  height,
  radius = radii.sm,
  style,
}: {
  width: DimensionValue;
  height: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    // Gentle pulse; static block when the user asked for reduced motion
    if (!reduceMotion) opacity.set(withRepeat(withTiming(0.45, { duration: 800 }), -1, true));
  }, [reduceMotion, opacity]);

  const animated = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <Animated.View
      style={[{ width, height, borderRadius: radius, backgroundColor: colors.surfaceAlt }, animated, style]}
    />
  );
}

/** Same footprint as <AnimeCard>. */
export function AnimeCardSkeleton({ width = 128 }: { width?: number }) {
  return (
    <View style={{ width }}>
      <Skeleton width={width} height={width * 1.45} radius={radii.lg} />
      <Skeleton width="90%" height={12} style={{ marginTop: space.sm }} />
      <Skeleton width="55%" height={10} style={{ marginTop: 6 }} />
    </View>
  );
}

/** Same footprint as <Shelf>. */
export function ShelfSkeleton({ count = 5 }: { count?: number }) {
  return (
    <View
      accessibilityLabel="Loading"
      style={{ flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, overflow: 'hidden' }}>
      {Array.from({ length: count }, (_, i) => (
        <AnimeCardSkeleton key={i} />
      ))}
    </View>
  );
}

/** Same footprint as an episode row on the anime screen. */
export function EpisodeSkeleton() {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        marginHorizontal: space.lg,
        marginBottom: space.sm,
        padding: space.sm,
        borderRadius: radii.md,
        backgroundColor: colors.surface,
      }}>
      <Skeleton width={120} height={68} />
      <View style={{ flex: 1, gap: 6 }}>
        <Skeleton width={70} height={10} />
        <Skeleton width="85%" height={14} />
      </View>
    </View>
  );
}

/** Same footprint as the Home "Today" header and spotlight card. */
export function HeroSkeleton({ topInset, visible }: { topInset: number; visible: boolean }) {
  const width = Dimensions.get('window').width - space.lg * 2;
  return (
    <View accessibilityLabel={visible ? 'Loading' : undefined}>
      <View style={{ paddingTop: topInset + space.md, paddingHorizontal: space.lg, paddingBottom: space.md, gap: 6 }}>
        {visible ? (
          <>
            <Skeleton width={150} height={12} />
            <Skeleton width={110} height={34} />
          </>
        ) : (
          <View style={{ height: 52 }} />
        )}
      </View>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}>
        {visible ? (
          <Skeleton width={width} height={Math.round(width * 1.15)} radius={radii.xl} />
        ) : (
          <View style={{ height: Math.round(width * 1.15) }} />
        )}
      </View>
      <View style={{ height: 6, marginTop: space.md }} />
    </View>
  );
}
