import { focusManager, onlineManager } from '@tanstack/react-query';
import * as Network from 'expo-network';
import { AppState } from 'react-native';

// TanStack Query's refetch-on-focus / refetch-on-reconnect listen to browser events,
// which don't exist in React Native. Wire them to the app lifecycle and network state.

focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener('change', (status) => handleFocus(status === 'active'));
  return () => sub.remove();
});

onlineManager.setEventListener((setOnline) => {
  // isConnected (not isInternetReachable): the Kitsune server is usually on the LAN
  const sub = Network.addNetworkStateListener((state) => setOnline(state.isConnected !== false));
  return () => sub.remove();
});
