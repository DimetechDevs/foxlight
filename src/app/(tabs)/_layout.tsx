import { Tabs } from 'expo-router';
import { Easing } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { AppTabBar, TAB_TRANSITION_MS } from '@/components/tab-bar';

export default function TabsLayout() {
  const reduceMotion = useReducedMotion();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: reduceMotion ? 'none' : 'shift',
        transitionSpec: reduceMotion ? undefined : {
          animation: 'timing',
          config: { duration: TAB_TRANSITION_MS, easing: Easing.out(Easing.cubic) },
        },
      }}
      tabBar={(props) => <AppTabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="search" options={{ title: 'Discover' }} />
      <Tabs.Screen name="downloads" options={{ title: 'Downloads' }} />
      <Tabs.Screen name="library" options={{ title: 'Library' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
