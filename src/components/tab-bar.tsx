import { Tabs } from 'expo-router';
import { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, IconName } from '@/components/icon';
import { useDownloads } from '@/lib/downloads';
import { colors, radius, space } from '@/lib/theme';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: Record<string, { label: string; icon: IconName; active: IconName }> = {
  index: { label: 'Home', icon: 'home-outline', active: 'home' },
  search: { label: 'Search', icon: 'search-outline', active: 'search' },
  downloads: { label: 'Downloads', icon: 'download-outline', active: 'download' },
  library: { label: 'Library', icon: 'bookmarks-outline', active: 'bookmarks' },
  settings: { label: 'Settings', icon: 'settings-outline', active: 'settings' },
};

/** Height the bar takes at the bottom of the screen (without the safe-area inset). */
export const TAB_BAR_HEIGHT = 64 + space.sm * 2;

const SPRING = LinearTransition.springify().damping(18).stiffness(220).reduceMotion(ReduceMotion.System);

/**
 * Floating pill navigation: outline icons, and the active tab grows into a lighter pill
 * with a filled icon and its label. The pill springs between tabs.
 */
export function PillTabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const activeDownloads = useDownloads(
    (s) => Object.values(s.entries).filter((e) => e.status === 'downloading' || e.status === 'queued').length,
  );

  return (
    <View style={[styles.wrap, { paddingBottom: insets.bottom + space.sm }]}>
      <View style={styles.bar} accessibilityRole="tablist">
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
            <Animated.View key={route.key} layout={SPRING} style={focused ? styles.slotActive : styles.slot}>
              <Pressable
                onPress={onPress}
                onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={badge ? `${title}, ${badge} downloading` : title}
                style={({ pressed }) => [styles.item, focused && styles.itemActive, pressed && !focused && { opacity: 0.6 }]}>
                <View>
                  <Icon
                    name={focused ? tab.active : tab.icon}
                    size={24}
                    color="#fff"
                    weight={focused ? 'fill' : 'regular'}
                  />
                  {badge ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
                    </View>
                  ) : null}
                </View>
                {focused ? (
                  <Animated.Text
                    entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
                    style={styles.label}
                    numberOfLines={1}>
                    {title}
                  </Animated.Text>
                ) : null}
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: space.lg, paddingTop: space.sm, backgroundColor: colors.bg },
  bar: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    backgroundColor: '#000',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  slot: { flexGrow: 0 },
  slotActive: { flexGrow: 1, flexShrink: 1, maxWidth: 160 },
  item: {
    height: 48,
    minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
  },
  itemActive: { backgroundColor: '#26262B', paddingHorizontal: space.lg },
  label: { color: '#fff', fontSize: 14, fontWeight: '700' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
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
