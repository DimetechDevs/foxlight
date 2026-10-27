import { Tabs } from 'expo-router';
import { ColorValue } from 'react-native';

import { Icon, IconName } from '@/components/icon';
import { useDownloads } from '@/lib/downloads';
import { colors } from '@/lib/theme';


function icon(name: IconName, active: IconName) {
  return function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <Icon name={focused ? active : name} size={22} color={color as string} />;
  };
}

export default function TabsLayout() {
  const activeDownloads = useDownloads(
    (st) => Object.values(st.entries).filter((e) => e.status === 'downloading' || e.status === 'queued').length,
  );
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home-outline', 'home') }} />
      <Tabs.Screen name="search" options={{ title: 'Search', tabBarIcon: icon('search-outline', 'search') }} />
      <Tabs.Screen
        name="downloads"
        options={{
          title: 'Downloads',
          tabBarIcon: icon('download-outline', 'download'),
          tabBarBadge: activeDownloads || undefined,
          tabBarBadgeStyle: { backgroundColor: colors.accent, color: '#111', fontSize: 10 },
        }}
      />
      <Tabs.Screen name="library" options={{ title: 'Library', tabBarIcon: icon('bookmarks-outline', 'bookmarks') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('settings-outline', 'settings') }} />
    </Tabs>
  );
}
