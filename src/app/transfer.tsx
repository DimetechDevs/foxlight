import * as Clipboard from 'expo-clipboard';
import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, PermissionsAndroid, Platform, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatBytes } from '@/components/download-button';
import { Button } from '@/components/ui';
import { offerDownloadedSeries, receiveDownloadedSeries, useDownloads } from '@/lib/downloads';
import { colors, font, radius, space } from '@/lib/theme';
import Vault from '../../modules/kitsune-vault';

const idle = { bytes: 0, total: 0, status: 'idle', message: '' };
type Invitation = Awaited<ReturnType<typeof offerDownloadedSeries>>;

export default function TransferScreen() {
  useKeepAwake('foxlight-transfer');
  const { animeId } = useLocalSearchParams<{ animeId?: string }>();
  const sending = animeId !== undefined;
  const id = Number(animeId);
  const entries = useDownloads((state) => state.settled);
  const completed = Object.values(entries).filter((entry) => entry.animeId === id && entry.status === 'done');
  const [input, setInput] = useState('');
  const [hotspot, setHotspot] = useState(true);
  const [invite, setInvite] = useState<Invitation | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(idle);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const insets = useSafeAreaInsets();
  const available = typeof Vault.offerSeriesTransfer === 'function' && typeof Vault.openSeriesWifiSettings === 'function';

  useEffect(() => () => {
    if (operation.current) {
      operation.current.abort();
      Vault.cancelSeriesTransfer();
    }
  }, []);

  useEffect(() => {
    if (!busy || !available) return;
    const timer = setInterval(() => {
      const next = Vault.seriesTransferProgress();
      setProgress(next);
      if (!sending || !invite) return;
      if (['complete', 'failed', 'cancelled'].includes(next.status)) {
        operation.current = null;
        setBusy(false);
        setInvite(null);
        setFailed(next.status === 'failed');
        setMessage(next.status === 'complete' ? 'Series sent.' :
          next.status === 'cancelled' ? 'Transfer cancelled.' : next.message || 'Transfer ended. Start again to retry.');
      }
    }, 500);
    return () => clearInterval(timer);
  }, [available, busy, invite, sending]);

  const start = async () => {
    if (operation.current || !available) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setProgress(idle);
    setInvite(null);
    setFailed(false);
    setMessage('');
    Keyboard.dismiss();
    let waiting = false;
    try {
      if (sending) {
        if (hotspot) {
          const permission = Number(Platform.Version) >= 33
            ? PermissionsAndroid.PERMISSIONS.NEARBY_WIFI_DEVICES
            : PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
          if (await PermissionsAndroid.request(permission) !== PermissionsAndroid.RESULTS.GRANTED)
            throw new Error('Allow nearby Wi-Fi access to start a hotspot, or use shared Wi-Fi.');
          if (controller.signal.aborted) return;
        }
        const offer = await offerDownloadedSeries(id, controller.signal, hotspot);
        if (controller.signal.aborted) {
          Vault.cancelSeriesTransfer();
          return;
        }
        waiting = true;
        setInvite(offer);
        return;
      }
      const result = await receiveDownloadedSeries(input, controller.signal);
      if (controller.signal.aborted) return;
      setInput('');
      setMessage(result.imported
        ? `${result.imported} episode${result.imported === 1 ? '' : 's'} added to Downloads.${result.skipped ? ` ${result.skipped} already on this phone.` : ''}`
        : 'These episodes are already on this phone.');
    } catch (error) {
      if (!controller.signal.aborted) {
        setFailed(true);
        setMessage(error instanceof Error ? error.message : 'Transfer failed. Try again.');
      }
    } finally {
      // A successful offer stays active until the sender receives an acknowledgement.
      if (!waiting) {
        operation.current = null;
        setBusy(false);
      }
    }
  };

  const cancel = () => {
    operation.current?.abort();
    Vault.cancelSeriesTransfer();
    setMessage('Transfer cancelled.');
    setFailed(false);
    if (sending && invite) {
      operation.current = null;
      setInvite(null);
      setBusy(false);
    }
  };

  const percent = progress.total > 0 ? Math.min(100, Math.floor(100 * progress.bytes / progress.total)) : 0;
  const validInput = hotspot ? /^\d{8}$/.test(input) : input.trim().length > 0;
  const joinDetails = invite?.network
    ? `Join Wi-Fi: ${invite.network}\nWi-Fi password: ${invite.password}\nFoxlight PIN: ${invite.pin}`
    : invite?.code ?? '';

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}>
      {sending && completed.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.title}>{completed[0].animeTitle}</Text>
          <Text style={styles.secondary}>
            {completed.length} downloaded episode{completed.length === 1 ? '' : 's'} · {formatBytes(completed.reduce((sum, entry) => sum + entry.bytes, 0))}
          </Text>
        </View>
      )}
      {!busy && !invite && available && (
        <View style={styles.mode}>
          <Button label="Hotspot" variant={hotspot ? 'primary' : 'ghost'} style={styles.modeButton} onPress={() => { setHotspot(true); setInput(''); }} />
          <Button label="Shared Wi-Fi" variant={hotspot ? 'ghost' : 'primary'} style={styles.modeButton} onPress={() => { setHotspot(false); setInput(''); }} />
        </View>
      )}
      {!invite && <Text style={styles.secondary}>
        {hotspot
          ? sending ? 'Create a temporary hotspot for the receiving phone.' : 'Join the sending phone’s hotspot, then enter the eight-digit Foxlight PIN.'
          : sending ? 'Connect both phones to the same Wi-Fi, then share the pairing code.' : 'Connect both phones to the same Wi-Fi and paste the full pairing code.'}
      </Text>}

      {!available ? <Text style={styles.error}>Install the latest Foxlight APK to transfer downloads.</Text> : null}
      {!sending && available && (
        <>
          {hotspot && !busy && <Button label="Open Wi-Fi settings" variant="ghost" icon="wifi-outline" onPress={() => {
            Vault.openSeriesWifiSettings().catch(() => { setFailed(true); setMessage('Open Wi-Fi settings from your Android Settings app.'); });
          }} />}
          <TextInput
            accessibilityLabel={hotspot ? 'Eight-digit Foxlight PIN' : 'Foxlight pairing code'}
            placeholder={hotspot ? 'Eight-digit PIN' : 'Paste pairing code'}
            placeholderTextColor={colors.muted}
            value={input}
            onChangeText={(value) => setInput(hotspot ? value.replace(/\D/g, '').slice(0, 8) : value)}
            keyboardType={hotspot ? 'number-pad' : 'default'}
            editable={!busy}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
        </>
      )}
      {invite && progress.status !== 'transferring' && (
        <View style={styles.card}>
          <Text style={styles.title}>{invite.network ? 'Connect the other phone' : 'Pairing code'}</Text>
          <Text style={styles.secondary}>{invite.network
            ? 'Join this network in Android Wi-Fi settings. If Android says it has no internet, stay connected. Then open Foxlight → Downloads → Receive a series.'
            : 'On the receiving phone, choose Shared Wi-Fi and paste the code.'}</Text>
          {invite.network ? (
            <>
              <Text selectable style={styles.detail}>Network: {invite.network}</Text>
              <Text selectable style={styles.detail}>Wi-Fi password: {invite.password}</Text>
              <View>
                <Text style={styles.secondary}>Foxlight PIN</Text>
                <Text selectable style={styles.pin}>{invite.pin}</Text>
              </View>
            </>
          ) : <Text selectable style={styles.code}>{invite.code}</Text>}
          <Button label={invite.network ? 'Share join details' : 'Share pairing code'} onPress={() => {
            Share.share({ message: joinDetails }).catch(() => { setFailed(true); setMessage('Could not share the join details.'); });
          }} />
          <Button label={invite.network ? 'Copy join details' : 'Copy code'} variant="ghost" onPress={() => {
            Clipboard.setStringAsync(joinDetails).then(() => { setFailed(false); setMessage('Copied.'); })
              .catch(() => { setFailed(true); setMessage('Could not copy the join details.'); });
          }} />
        </View>
      )}
      {busy && (
        <View style={styles.card}>
          <Text style={styles.title} accessibilityLiveRegion="polite">
            {progress.status === 'transferring' ? (sending ? 'Sending episodes' : 'Receiving episodes')
              : progress.status === 'complete' ? 'Saving to Downloads'
                : progress.status === 'pairing' ? 'Checking the pairing credentials'
                  : invite ? 'Waiting for the other phone' : sending && hotspot ? 'Starting hotspot' : 'Connecting'}
          </Text>
          {sending && progress.status === 'waiting' && progress.message ? (
            <Text style={styles.secondary} accessibilityLiveRegion="polite">{progress.message}</Text>
          ) : null}
          {progress.status === 'transferring' && <>
            <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
              <View style={[styles.fill, { width: `${percent}%` }]} />
            </View>
            <Text style={styles.secondary}>{formatBytes(progress.bytes)} of {formatBytes(progress.total)}</Text>
          </>}
          <Button label="Cancel transfer" variant="ghost" onPress={cancel} />
        </View>
      )}
      {!busy && available && (
        <Button label={sending ? hotspot ? 'Start hotspot' : 'Create pairing code' : 'Receive series'}
          disabled={sending ? completed.length === 0 : !validInput} onPress={start} />
      )}
      {message ? <Text accessibilityLiveRegion="polite" style={failed ? styles.error : styles.secondary}>{message}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg },
  mode: { flexDirection: 'row', gap: space.sm },
  modeButton: { flex: 1 },
  card: { gap: space.md, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.surface },
  title: { color: colors.text, ...font.headline },
  secondary: { color: colors.muted, ...font.subhead },
  error: { color: colors.danger, ...font.subhead },
  code: { color: colors.text, ...font.footnote, fontFamily: 'monospace' },
  detail: { color: colors.text, ...font.subhead },
  pin: { color: colors.text, ...font.title2, fontVariant: ['tabular-nums'], letterSpacing: 2 },
  input: { minHeight: 52, paddingHorizontal: space.lg, color: colors.text, ...font.body, backgroundColor: colors.surface, borderRadius: radius.lg },
  track: { height: 6, overflow: 'hidden', backgroundColor: colors.surfaceAlt, borderRadius: radius.pill },
  fill: { height: 6, backgroundColor: colors.accent },
});
