import { useNetworkState } from 'expo-network';
import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { colors, radius, space } from '@/lib/theme';

/**
 * A small pill under the status bar while the phone has no connection, and a brief
 * "Back online" when it returns. It never takes touches, and stays out of the player.
 */
export function OfflineNotice() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const net = useNetworkState();
  // Unknown (still checking) counts as online, so launch never flashes the notice
  const offline = net.isConnected === false || net.isInternetReachable === false;

  // Adjusted during render when the connection flips, then cleared by a timer
  const [wasOffline, setWasOffline] = useState(offline);
  const [backOnline, setBackOnline] = useState(false);
  if (offline !== wasOffline) {
    setWasOffline(offline);
    setBackOnline(!offline);
  }
  useEffect(() => {
    if (!backOnline) return;
    const t = setTimeout(() => setBackOnline(false), 2500);
    return () => clearTimeout(t);
  }, [backOnline]);

  if (pathname === '/watch' || (!offline && !backOnline)) return null;

  return (
    <View pointerEvents="none" style={[styles.wrap, { top: insets.top + space.xs }]}>
      <Animated.View
        key={offline ? 'offline' : 'online'}
        entering={FadeInUp.duration(220).reduceMotion(ReduceMotion.System)}
        exiting={FadeOutUp.duration(180).reduceMotion(ReduceMotion.System)}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        style={styles.pill}>
        <Icon
          name={offline ? 'cloud-offline-outline' : 'wifi-outline'}
          size={16}
          color={offline ? colors.text : colors.success}
        />
        <Text style={styles.text}>{offline ? "You're offline · Downloads still play" : 'Back online'}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 50, elevation: 50 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 36,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  text: { color: colors.text, fontSize: 14, fontWeight: '600' },
});
