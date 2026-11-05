import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Paths } from 'expo-file-system';
import { router } from 'expo-router';
import { Children, Fragment, ReactNode, useMemo, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { formatBytes } from '@/components/download-button';
import { Icon, IconName } from '@/components/icon';
import { showToast } from '@/components/toast';
import { Button } from '@/components/ui';
import { checkServer } from '@/lib/api';
import { installedVersion, isNewer, openUpdateSite, useUpdateCheck } from '@/lib/updates';
import { DEVELOPER } from '@/lib/developer';
import { storageUsed, useDownloads } from '@/lib/downloads';
import { clearHistory } from '@/lib/library';
import { normalizeServerUrl, SERVER_PRESETS, Settings, useSettings } from '@/lib/settings';
import { colors, font, radius, space } from '@/lib/theme';

const continuous = Platform.OS === 'ios' ? ({ borderCurve: 'continuous' } as const) : null;

// Every icon tile uses the app accent; colour is kept for meaning (status, destructive rows)
const TINT = {
  server: colors.accent,
  playback: colors.accent,
  subtitles: colors.accent,
  quality: colors.accent,
  downloads: colors.accent,
  data: colors.accent,
  about: colors.accent,
} as const;

const SUBTITLE_LANGS = ['English', 'Spanish', 'Portuguese', 'French', 'German', 'Italian', 'Arabic'];
const QUALITIES: { value: number | null; label: string; sub: string }[] = [
  { value: null, label: 'Auto', sub: 'Best the server and your connection allow' },
  { value: 1080, label: '1080p', sub: 'Full HD' },
  { value: 720, label: '720p', sub: 'HD, uses less data' },
  { value: 480, label: '480p', sub: 'Data saver' },
  { value: 360, label: '360p', sub: 'Lowest data use' },
];
const CONNECTIONS = [
  { value: 2, sub: 'Gentle on slow or busy servers' },
  { value: 4, sub: 'Balanced' },
  { value: 6, sub: 'Fast (recommended)' },
  { value: 8, sub: 'Fastest; lower it if downloads fail' },
];

type SheetKind = 'server' | 'audio' | 'subs' | 'quality' | 'connections';

/** Pings the server's health endpoint; cached briefly so revisiting the tab is instant */
function useServerStatus(base: string) {
  return useQuery({
    queryKey: ['health', base],
    queryFn: async () => {
      const started = Date.now();
      const res = await checkServer(base);
      return { version: res.version, ms: Date.now() - started };
    },
    staleTime: 30_000,
    retry: false,
  });
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { settings, update } = useSettings();
  const queryClient = useQueryClient();
  const status = useServerStatus(settings.serverUrl);
  const appUpdate = useUpdateCheck();
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [confirmAdult, setConfirmAdult] = useState(false);

  // Seven quick taps on Version reveal the hidden menu, like Android's developer options
  const versionTaps = useRef({ count: 0, last: 0 });
  const countVersionTap = () => {
    const now = Date.now();
    const taps = versionTaps.current;
    taps.count = now - taps.last < 1500 ? taps.count + 1 : 1;
    taps.last = now;
    if (settings.hiddenUnlocked) return taps.count === 1;
    if (taps.count >= 7) {
      taps.count = 0;
      update({ hiddenUnlocked: true });
      showToast('Hidden settings unlocked');
    } else if (taps.count >= 4) {
      showToast(`${7 - taps.count} more taps to unlock hidden settings`);
    }
    // Only the first tap of a run checks for updates
    return taps.count === 1;
  };

  // The saved address is never put back into an editable field; changing it means typing a new one
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preset = SERVER_PRESETS.find((p) => p.url === settings.serverUrl);
  const masked = preset ? preset.private : true; // custom servers are masked too
  const serverName = preset?.label ?? 'Custom server';

  const entries = useDownloads((s) => s.settled);
  // Recomputed when downloads change
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const used = useMemo(() => storageUsed(), [entries]);
  const downloadCount = Object.keys(entries).length;

  const startEditing = () => {
    setEditing(true);
    setError(null);
  };

  const switchServer = async (value: string) => {
    const next = normalizeServerUrl(value);
    if (!next) return;
    setTesting(true);
    setError(null);
    try {
      const res = await checkServer(next);
      update({ serverUrl: next });
      queryClient.invalidateQueries();
      setEditing(false);
      setDraft('');
      showToast(`Connected${res.version ? ` · server v${res.version}` : ''}`);
    } catch (e: any) {
      setError(e?.message || 'Could not connect');
      if (!editing) showToast(`Could not connect: ${e?.message || 'unknown error'}`);
    } finally {
      setTesting(false);
    }
  };

  const statusText =
    testing || (status.isFetching && !status.data)
      ? 'Checking connection…'
      : status.isError
        ? "Can't reach the server"
        : `Connected${status.data?.version ? ` · v${status.data.version}` : ''} · ${status.data?.ms ?? 0} ms`;
  const statusColor = testing || status.isFetching ? colors.muted : status.isError ? colors.danger : colors.success;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + space.md, paddingHorizontal: space.lg, paddingBottom: space.xxl }}>
        <Text style={styles.h1} accessibilityRole="header">
          Settings
        </Text>

        {/* Connection overview */}
        <View style={styles.hero}>
          <View style={[styles.heroIcon, { backgroundColor: tintBg(TINT.server) }]}>
            <Icon name="server" size={26} color={TINT.server} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.heroTitle}>{serverName}</Text>
            <View style={styles.statusRow} accessibilityLiveRegion="polite">
              <View style={[styles.dot, { backgroundColor: statusColor }]} />
              <Text style={styles.heroSub} numberOfLines={1}>
                {statusText}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => status.refetch()}
            disabled={status.isFetching}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="Check connection again"
            style={({ pressed }) => [styles.roundBtn, (pressed || status.isFetching) && { opacity: 0.5 }]}>
            <Icon name="refresh" size={18} color={colors.text} />
          </Pressable>
        </View>

        <Section
          title="Server"
          footer="Server 1 works from anywhere. Home PC works when your phone is on the same Wi-Fi as your PC.">
          <SettingRow icon="server" tint={TINT.server} title="Source" value={serverName} onPress={() => setSheet('server')} />
          {editing ? (
            <View style={styles.editor}>
              <TextInput
                value={draft}
                onChangeText={(t) => {
                  setDraft(t);
                  setError(null);
                }}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                keyboardType="url"
                returnKeyType="go"
                onSubmitEditing={() => draft.trim() && switchServer(draft)}
                placeholder="https://your-server.example"
                placeholderTextColor={colors.muted}
                style={styles.input}
                accessibilityLabel="New server address"
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button
                  label={testing ? 'Testing…' : 'Save & test'}
                  icon="flash-outline"
                  onPress={() => switchServer(draft)}
                  disabled={testing || !draft.trim()}
                  style={{ flex: 1 }}
                />
                <Button
                  label="Cancel"
                  variant="ghost"
                  disabled={testing}
                  onPress={() => {
                    setEditing(false);
                    setDraft('');
                    setError(null);
                  }}
                />
              </View>
            </View>
          ) : (
            <SettingRow
              icon={masked ? 'lock-outline' : 'website'}
              tint={TINT.server}
              title="Address"
              value={masked ? '••••••••' : settings.serverUrl.replace(/^https?:\/\//, '')}
              valueLabel={masked ? 'hidden' : undefined}
              action="Change"
              onPress={startEditing}
            />
          )}
        </Section>

        <Section title="Playback">
          <SettingRow
            icon="headphones"
            tint={TINT.playback}
            title="Audio"
            value={settings.audio === 'dub' ? 'Dub (English)' : 'Sub (Japanese)'}
            onPress={() => setSheet('audio')}
          />
          <SettingRow
            icon="subtitles"
            tint={TINT.subtitles}
            title="Subtitle language"
            value={settings.subtitleLang}
            onPress={() => setSheet('subs')}
          />
          <SettingRow
            icon="hd"
            tint={TINT.quality}
            title="Streaming quality"
            value={settings.streamQuality ? `${settings.streamQuality}p` : 'Auto'}
            onPress={() => setSheet('quality')}
          />
          <SwitchRow
            icon="fast-forward"
            tint={TINT.playback}
            title="Skip intro & outro"
            subtitle="Jump past openings and endings automatically"
            value={settings.autoSkip}
            onChange={(v) => update({ autoSkip: v })}
          />
          <SwitchRow
            icon="playlist-play"
            tint={TINT.playback}
            title="Autoplay next episode"
            value={settings.autoNext}
            onChange={(v) => update({ autoNext: v })}
          />
        </Section>

        <Section title="Downloads" footer="Downloads ask for a quality each time and play only inside Foxlight.">
          <SwitchRow
            icon="wifi-outline"
            tint={TINT.downloads}
            title="Wi-Fi only"
            subtitle="Wait for Wi-Fi instead of using mobile data"
            value={settings.wifiOnly}
            onChange={(v) => update({ wifiOnly: v })}
          />
          <SwitchRow
            icon="sparkle"
            tint={TINT.downloads}
            title="Smart downloads"
            subtitle="After you finish a downloaded episode, download the next one and remove the watched one"
            value={settings.smartDownloads}
            onChange={(v) => update({ smartDownloads: v })}
          />
          <SettingRow
            icon="plugs"
            tint={TINT.downloads}
            title="Connections per download"
            value={String(settings.downloadConnections)}
            onPress={() => setSheet('connections')}
          />
          <SettingRow
            icon="database"
            tint={TINT.downloads}
            title="Storage"
            subtitle={`${downloadCount} episode${downloadCount === 1 ? '' : 's'} · ${formatBytes(Paths.availableDiskSpace)} free`}
            value={formatBytes(used)}
            onPress={() => router.navigate('/downloads')}
          />
        </Section>

        <Section title="Data">
          <SettingRow
            icon="history"
            tint={TINT.data}
            title="Clear watch history"
            danger
            onPress={() => {
              const undo = clearHistory();
              showToast('Watch history cleared', { label: 'Undo', onPress: undo });
            }}
          />
          <SettingRow
            icon="broom"
            tint={TINT.data}
            title="Clear cached pages"
            subtitle="Home and anime pages saved for quick loading"
            danger
            onPress={() => {
              queryClient.clear();
              showToast('Cached pages cleared');
            }}
          />
        </Section>

        <Section title="About">
          {DEVELOPER.name ? (
            <View style={styles.devRow}>
              <View style={styles.devAvatar}>
                <Text style={styles.devInitial}>{DEVELOPER.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{DEVELOPER.name}</Text>
                <Text style={styles.rowSub}>{DEVELOPER.tagline ?? 'Developer'}</Text>
              </View>
            </View>
          ) : null}
          {DEVELOPER.links.map((link) => (
            <SettingRow
              key={link.url}
              icon={link.icon}
              tint={TINT.about}
              title={link.label}
              external
              onPress={() => Linking.openURL(link.url).catch(() => showToast('Could not open that link'))}
            />
          ))}
          <SettingRow
            icon="arrow-down-circle-outline"
            tint={TINT.about}
            title="Version"
            value={`v${installedVersion}`}
            subtitle={
              appUpdate.isFetching
                ? 'Checking for updates…'
                : appUpdate.available
                  ? `v${appUpdate.latest} is available · tap to get it`
                  : appUpdate.isError
                    ? "Couldn't check for updates · tap to try again"
                    : 'Up to date'
            }
            external={appUpdate.available}
            onPress={() => {
              if (!countVersionTap()) return;
              if (appUpdate.available) {
                openUpdateSite().catch(() => showToast('Could not open the download page'));
                return;
              }
              appUpdate.refetch().then((r) => {
                if (r.isError) showToast("Couldn't reach the download page");
                else if (r.data && isNewer(r.data.version, installedVersion)) showToast(`v${r.data.version} is available`);
                else showToast("You're on the latest version");
              });
            }}
          />
        </Section>

        {settings.hiddenUnlocked ? (
          <Section title="Hidden" footer="18+ anime show up in search and browse. They can be watched but never downloaded.">
            <SwitchRow
              icon="lock-outline"
              tint={TINT.about}
              title="Show 18+ anime"
              subtitle="Adult titles in search, genres and tags"
              value={settings.showAdult}
              onChange={(v) => (v ? setConfirmAdult(true) : update({ showAdult: false }))}
            />
            <SettingRow
              icon="close"
              tint={TINT.about}
              title="Hide this menu"
              subtitle="Also turns 18+ anime off; tap Version seven times to bring it back"
              onPress={() => {
                update({ hiddenUnlocked: false, showAdult: false });
                showToast('Hidden settings hidden');
              }}
            />
          </Section>
        ) : null}
      </ScrollView>
      {/* Keeps scrolled rows from running under the status bar */}
      <View pointerEvents="none" style={[styles.statusBarBackdrop, { height: insets.top }]} />

      <BottomSheet
        visible={confirmAdult}
        title="Show 18+ anime?"
        subtitle="Only turn this on if you are 18 or older."
        onClose={() => setConfirmAdult(false)}>
        <View style={{ gap: space.sm }}>
          <Button
            label="I'm 18 or older"
            onPress={() => {
              update({ showAdult: true });
              setConfirmAdult(false);
            }}
          />
          <Button label="Cancel" variant="ghost" onPress={() => setConfirmAdult(false)} />
        </View>
      </BottomSheet>

      <ChoiceSheet
        visible={sheet === 'server'}
        title="Server"
        subtitle="Where anime and streams come from"
        options={[
          ...SERVER_PRESETS.map((p) => ({ value: p.url as string, label: p.label, sub: p.private ? 'Address hidden' : p.url })),
          { value: 'custom', label: 'Custom address…', sub: 'Type the address of your own server' },
        ]}
        selected={preset ? settings.serverUrl : 'custom'}
        onPick={(v) => {
          setSheet(null);
          if (v === 'custom') startEditing();
          else if (v !== settings.serverUrl) switchServer(v);
        }}
        onClose={() => setSheet(null)}
      />
      <ChoiceSheet
        visible={sheet === 'audio'}
        title="Audio"
        subtitle="Used when an episode has both"
        options={[
          { value: 'sub', label: 'Sub (Japanese)', sub: 'Original voices with subtitles' },
          { value: 'dub', label: 'Dub (English)', sub: 'English voices' },
        ]}
        selected={settings.audio}
        onPick={(v) => {
          update({ audio: v as Settings['audio'] });
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <ChoiceSheet
        visible={sheet === 'subs'}
        title="Subtitle language"
        subtitle="Picked automatically when a stream offers it"
        options={SUBTITLE_LANGS.map((l) => ({ value: l, label: l }))}
        selected={settings.subtitleLang}
        onPick={(v) => {
          update({ subtitleLang: v });
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <ChoiceSheet
        visible={sheet === 'quality'}
        title="Streaming quality"
        subtitle="You can still switch in the player"
        options={QUALITIES.map((q) => ({ value: String(q.value), label: q.label, sub: q.sub }))}
        selected={String(settings.streamQuality)}
        onPick={(v) => {
          update({ streamQuality: v === 'null' ? null : Number(v) });
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <ChoiceSheet
        visible={sheet === 'connections'}
        title="Connections per download"
        subtitle="How many pieces of an episode download at once"
        options={CONNECTIONS.map((c) => ({ value: String(c.value), label: String(c.value), sub: c.sub }))}
        selected={String(settings.downloadConnections)}
        onPick={(v) => {
          update({ downloadConnections: Number(v) });
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
    </View>
  );
}

// ---------- building blocks ----------

const tintBg = (hex: string) => `${hex}2E`; // ~18% alpha

/** A titled, rounded group of rows with hairline dividers between them */
function Section({ title, footer, children }: { title: string; footer?: string; children: ReactNode }) {
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.group}>
        {rows.map((row, i) => (
          <Fragment key={i}>
            {i > 0 ? <View style={styles.divider} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
      {footer ? <Text style={styles.footer}>{footer}</Text> : null}
    </View>
  );
}

function IconTile({ icon, tint }: { icon: IconName; tint: string }) {
  return (
    <View style={[styles.tile, { backgroundColor: tintBg(tint) }]}>
      <Icon name={icon} size={18} color={tint} />
    </View>
  );
}

function SettingRow({
  icon,
  tint,
  title,
  subtitle,
  value,
  valueLabel,
  action,
  danger,
  external,
  onPress,
}: {
  icon: IconName;
  tint: string;
  title: string;
  subtitle?: string;
  value?: string;
  /** Spoken instead of `value` (e.g. for a masked address) */
  valueLabel?: string;
  /** Trailing text button instead of a chevron */
  action?: string;
  danger?: boolean;
  external?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? (external ? 'link' : 'button') : 'text'}
      accessibilityLabel={[title, valueLabel ?? value, subtitle].filter(Boolean).join(', ')}
      accessibilityHint={external ? 'Opens outside the app' : undefined}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      <IconTile icon={icon} tint={tint} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, danger && { color: colors.danger }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSub} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {action ? (
        <Text style={styles.action}>{action}</Text>
      ) : external ? (
        <Icon name="external" size={16} color={colors.muted} />
      ) : onPress && !danger ? (
        <Icon name="chevron-forward" size={16} color={colors.muted} />
      ) : null}
    </Pressable>
  );
}

function SwitchRow({
  icon,
  tint,
  title,
  subtitle,
  value,
  onChange,
}: {
  icon: IconName;
  tint: string;
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  // The whole row toggles, not just the small switch
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      <IconTile icon={icon} tint={tint} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {subtitle ? <Text style={styles.rowSub}>{subtitle}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.accent, false: colors.border }}
        thumbColor={colors.text}
        importantForAccessibility="no-hide-descendants"
      />
    </Pressable>
  );
}

/** Bottom sheet with a single-choice list */
function ChoiceSheet({
  visible,
  title,
  subtitle,
  options,
  selected,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: { value: string; label: string; sub?: string }[];
  selected: string;
  onPick: (value: string) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} title={title} subtitle={subtitle} onClose={onClose}>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space.xs }}>
        {options.map((o) => {
          const active = o.value === selected;
          return (
            <Pressable
              key={o.value}
              onPress={() => onPick(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={o.sub ? `${o.label}, ${o.sub}` : o.label}
              style={({ pressed }) => [styles.choice, active && styles.choiceActive, pressed && styles.rowPressed]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, active && { color: colors.accent }]}>{o.label}</Text>
                {o.sub ? <Text style={styles.rowSub}>{o.sub}</Text> : null}
              </View>
              <Icon name={active ? 'checkmark-circle' : 'circle'} size={22} color={active ? colors.accent : colors.border} />
            </Pressable>
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  h1: { color: colors.text, ...font.largeTitle, marginBottom: space.lg },
  statusBarBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.bg },

  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    ...continuous,
  },
  heroIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', ...continuous },
  heroTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  heroSub: { flex: 1, color: colors.muted, fontSize: 13, fontVariant: ['tabular-nums'] },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  roundBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
  },

  section: { marginTop: space.xl },
  sectionTitle: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: space.sm,
    marginLeft: space.lg,
  },
  group: {
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    ...continuous,
  },
  footer: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: space.sm, marginHorizontal: space.lg },
  // Starts after the icon tile, like native grouped lists
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: space.lg + 32 + space.md },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.lg,
  },
  rowPressed: { backgroundColor: colors.surfaceAlt },
  tile: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center', ...continuous },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  rowSub: { color: colors.muted, fontSize: 12, lineHeight: 16, marginTop: 2 },
  value: { maxWidth: '45%', color: colors.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
  action: { color: colors.accent, fontSize: 14, fontWeight: '700' },

  editor: { padding: space.lg, gap: space.md },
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
  error: { color: colors.danger, fontSize: 13 },

  devRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  devAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  devInitial: { color: colors.accent, fontSize: 18, fontWeight: '800' },

  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
  },
  choiceActive: { backgroundColor: colors.accentSoft },
});
