import { Tabs } from 'expo-router';
import { ComponentProps, useState } from 'react';
import { I18nManager, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useDerivedValue, useReducedMotion, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, IconName } from '@/components/icon';
import { useDownloads } from '@/lib/downloads';
import { colors, radius, space } from '@/lib/theme';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: Record<string, { label: string; icon: IconName; active: IconName }> = {
  index: { label: 'Home', icon: 'home-outline', active: 'home' },
  search: { label: 'Discover', icon: 'search-outline', active: 'search' },
  downloads: { label: 'Downloads', icon: 'download-outline', active: 'download' },
  library: { label: 'Library', icon: 'bookmarks-outline', active: 'bookmarks' },
  settings: { label: 'Settings', icon: 'settings-outline', active: 'settings' },
};

/** Height the bar takes at the bottom of the screen (without the safe-area inset). */
export const TAB_BAR_HEIGHT = 80;
export const TAB_TRANSITION_MS = 230;

export function AppTabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const reduceMotion = useReducedMotion();
  const index = state.index;
  const slot = width / state.routes.length;
  const direction = I18nManager.isRTL ? -1 : 1;
  const position = useDerivedValue(() => reduceMotion ? index : withTiming(index, {
    duration: TAB_TRANSITION_MS,
    easing: Easing.out(Easing.cubic),
  }));
  const selection = useAnimatedStyle(() => ({
    transform: [{ translateX: direction * position.get() * slot }],
  }));
  const activeDownloads = useDownloads(
    (s) => Object.values(s.entries).filter((e) => e.status === 'downloading' || e.status === 'queued').length,
  );

  return (
    <View style={[styles.wrap, {
      paddingBottom: insets.bottom + space.sm,
      paddingLeft: insets.left + space.md,
      paddingRight: insets.right + space.md,
    }]}>
      <View style={styles.bar}>
        <View style={styles.track} onLayout={event => setWidth(event.nativeEvent.layout.width)} accessibilityRole="tablist">
          <Animated.View pointerEvents="none" style={[styles.selection, { width: slot }, selection]} />
          {state.routes.map((route, index) => {
            const tab = TABS[route.name];
            if (!tab) return null;
            const focused = index === state.index;
            const title = descriptors[route.key]?.options.title ?? tab.label;
            const badge = route.name === 'downloads' && activeDownloads > 0 ? activeDownloads : 0;

            const onPress = () => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            };

            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={badge ? `${title}, ${badge} downloading` : title}
                style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }]}>
                <View style={styles.icon}>
                  <Icon
                    name={focused ? tab.active : tab.icon}
                    size={24}
                    color={focused ? colors.accent : colors.muted}
                    weight={focused ? 'bold' : 'regular'}
                  />
                  {badge ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.label, focused && styles.activeLabel]} numberOfLines={1} adjustsFontSizeToFit>
                  {title}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.bg, alignItems: 'center', paddingTop: space.sm },
  bar: {
    width: '100%',
    maxWidth: 540,
    height: TAB_BAR_HEIGHT - 2 * space.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 4,
    boxShadow: '0 4px 12px rgba(0,0,0,0.24)',
  },
  track: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  selection: {
    position: 'absolute',
    start: 0,
    top: 0,
    bottom: 0,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
  },
  item: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  icon: { width: 42, height: 26, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.muted, fontSize: 11, lineHeight: 14, fontWeight: '600', maxWidth: '96%' },
  activeLabel: { color: colors.accent },
  badge: {
    position: 'absolute',
    top: -2,
    right: -1,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 8,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#111', fontSize: 10, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
