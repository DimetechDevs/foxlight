import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showToast } from '@/components/toast';
import { Button, Chip } from '@/components/ui';
import { checkServer } from '@/lib/api';
import { Icon } from '@/components/icon';
import { DEVELOPER } from '@/lib/developer';
import { clearHistory } from '@/lib/library';
import { normalizeServerUrl, SERVER_PRESETS, useSettings } from '@/lib/settings';
import { colors, radius, space } from '@/lib/theme';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { settings, update } = useSettings();
  const queryClient = useQueryClient();
  // The saved address is never put back into an editable field; changing it means typing a new one
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  const preset = SERVER_PRESETS.find((p) => p.url === settings.serverUrl);
  const masked = preset ? preset.private : true; // custom servers are masked too

  const save = async (value: string) => {
    const next = normalizeServerUrl(value);
    if (!next) return;
    setTesting(true);
    setStatus(null);
    try {
      const res = await checkServer(next);
      setStatus({ ok: true, text: `Connected · server v${res.version ?? '?'}` });
      update({ serverUrl: next });
      queryClient.invalidateQueries();
      setEditing(false);
      setDraft('');
    } catch (e: any) {
      setStatus({ ok: false, text: e?.message || 'Could not connect' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.md, padding: space.lg, gap: space.lg }}>
      <Text style={styles.h1}>Settings</Text>

      <View style={styles.card}>
        <Text style={styles.label}>Server</Text>
        <Text style={styles.hint}>
          Where the app gets anime and streams from. Use the website from anywhere, or your own PC running the Kitsune server
          (npm run dev / docker) when on the same Wi-Fi.
        </Text>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {SERVER_PRESETS.map((p) => (
            <Chip
              key={p.url}
              label={p.label}
              active={settings.serverUrl === p.url}
              onPress={() => save(p.url)}
            />
          ))}
          {!preset ? <Chip label="Custom server" active onPress={() => {}} /> : null}
        </View>

        {editing ? (
          <>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              keyboardType="url"
              placeholder="https://your-server.example"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                label={testing ? 'Testing…' : 'Save & test'}
                icon="flash-outline"
                onPress={() => save(draft)}
                disabled={testing || !draft.trim()}
                style={{ flex: 1 }}
              />
              <Button
                label="Cancel"
                variant="ghost"
                onPress={() => {
                  setEditing(false);
                  setDraft('');
                }}
              />
            </View>
          </>
        ) : (
          <View style={styles.addressRow}>
            <Icon name={masked ? 'lock-outline' : 'website'} size={18} color={colors.muted} />
            <Text
              style={[styles.address, masked && styles.addressMasked]}
              numberOfLines={1}
              accessibilityLabel={masked ? 'Server address hidden' : settings.serverUrl}>
              {masked ? '••••••••••••••' : settings.serverUrl}
            </Text>
            <Pressable
              onPress={() => {
                setEditing(true);
                setStatus(null);
              }}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Change server address">
              <Text style={styles.change}>Change</Text>
            </Pressable>
          </View>
        )}
        {status ? <Text style={{ color: status.ok ? colors.success : colors.danger }}>{status.text}</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Preferred audio</Text>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Chip label="Sub (Japanese)" active={settings.audio === 'sub'} onPress={() => update({ audio: 'sub' })} />
          <Chip label="Dub (English)" active={settings.audio === 'dub'} onPress={() => update({ audio: 'dub' })} />
        </View>

        <Text style={[styles.label, { marginTop: space.md }]}>Subtitle language</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm, rowGap: space.md }}>
          {['English', 'Spanish', 'Portuguese', 'French', 'German', 'Italian', 'Arabic'].map((l) => (
            <Chip key={l} label={l} active={settings.subtitleLang === l} onPress={() => update({ subtitleLang: l })} />
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <Row label="Auto-skip intro & outro" value={settings.autoSkip} onChange={(v) => update({ autoSkip: v })} />
        <Row label="Auto-play next episode" value={settings.autoNext} onChange={(v) => update({ autoNext: v })} />
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Streaming quality</Text>
        <Text style={styles.hint}>
          Used when an episode starts. You can change it in the player, which lists what each server offers.
          Downloads ask for a quality every time.
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm, rowGap: space.md }}>
          {[null, 1080, 720, 480, 360].map((q) => (
            <Chip
              key={q ?? 'auto'}
              label={q ? `${q}p` : 'Auto'}
              active={settings.streamQuality === q}
              onPress={() => update({ streamQuality: q })}
            />
          ))}
        </View>
        <Row label="Download on Wi-Fi only" value={settings.wifiOnly} onChange={(v) => update({ wifiOnly: v })} />

        <Text style={[styles.label, { marginTop: space.sm }]}>Connections per download</Text>
        <Text style={styles.hint}>
          How many pieces of an episode download at once. More is usually faster; lower it if the server starts failing.
        </Text>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {[2, 4, 6, 8].map((n) => (
            <Chip key={n} label={String(n)} active={settings.downloadConnections === n} onPress={() => update({ downloadConnections: n })} />
          ))}
        </View>
      </View>

      <Button
        label="Clear watch history"
        icon="trash-outline"
        variant="ghost"
        onPress={() => {
          const undo = clearHistory();
          showToast('Watch history cleared', { label: 'Undo', onPress: undo });
        }}
      />
      {DEVELOPER.name ? (
        <View style={styles.card}>
          <Text style={styles.label}>About</Text>
          <View style={styles.devRow}>
            <View style={styles.devAvatar}>
              <Text style={styles.devInitial}>{DEVELOPER.name.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.devName}>{DEVELOPER.name}</Text>
              {DEVELOPER.tagline ? <Text style={styles.hint}>{DEVELOPER.tagline}</Text> : null}
            </View>
          </View>
          {DEVELOPER.links.map((link) => (
            <Pressable
              key={link.url}
              onPress={() => Linking.openURL(link.url).catch(() => showToast('Could not open that link'))}
              accessibilityRole="link"
              accessibilityLabel={`${link.label}, opens outside the app`}
              style={({ pressed }) => [styles.linkRow, pressed && { backgroundColor: colors.surfaceAlt }]}>
              <Icon name={link.icon} size={22} color={colors.accent} />
              <Text style={styles.linkLabel}>{link.label}</Text>
              <Icon name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      ) : null}

      <Text style={styles.version}>
        Foxlight v{Constants.expoConfig?.version ?? '?'}
      </Text>
    </ScrollView>
  );
}

function Row({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.accent, false: colors.border }}
        thumbColor={colors.text}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { color: colors.text, fontSize: 28, fontWeight: '800' },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  label: { color: colors.text, fontSize: 15, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  input: {
    height: 46,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 15,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowLabel: { color: colors.text, fontSize: 15 },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 46,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  address: { flex: 1, color: colors.text, fontSize: 15 },
  addressMasked: { letterSpacing: 2, color: colors.muted },
  change: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  devRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  devAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  devInitial: { color: colors.accent, fontSize: 20, fontWeight: '800' },
  devName: { color: colors.text, fontSize: 16, fontWeight: '700' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, paddingHorizontal: space.sm, borderRadius: radius.md },
  linkLabel: { flex: 1, color: colors.text, fontSize: 15 },
  version: { color: colors.muted, fontSize: 12, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
