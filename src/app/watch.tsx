import { Image } from 'expo-image';
import { useKeepAwake } from 'expo-keep-awake';
import { LinearGradient } from 'expo-linear-gradient';
import * as NavigationBar from 'expo-navigation-bar';
import { router, useLocalSearchParams } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlayerIcon, PlayerIconName } from '@/components/player-icon';
import { SideSheet } from '@/components/side-sheet';
import { Button } from '@/components/ui';
import { getPlayback, playback, usePlayback } from '@/lib/playback';
import { AudioPref, useSettings } from '@/lib/settings';
import { formatTime } from '@/lib/subtitles';
import { colors, font, radius, space } from '@/lib/theme';
import Vault from '../../modules/kitsune-vault';

type Params = { id: string; ep: string; audio?: AudioPref; provider?: string };

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export default function WatchScreen() {
  const params = useLocalSearchParams<Params>();
  useKeepAwake();

  // Open (or keep) the session; leaving this screen hands the video to the mini player
  useEffect(() => {
    playback.open({
      id: Number(params.id),
      ep: Number(params.ep),
      audio: params.audio === 'dub' ? 'dub' : 'sub',
      preferred: params.provider || undefined,
    });
    playback.setMode('full');
    return () => {
      if (getPlayback().session) playback.setMode('mini');
    };
    // Params are only read when the screen opens; episode changes go through the engine
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Full-screen landscape while this screen is open
  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    NavigationBar.setVisibilityAsync('hidden').catch(() => {});
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      NavigationBar.setVisibilityAsync('visible').catch(() => {});
      // Brightness set by swiping only applies while watching
      Vault.setBrightness(-1).catch(() => {});
    };
  }, []);

  return (
    <View style={styles.root}>
      <StatusBar hidden />
      <FullPlayer />
    </View>
  );
}

function FullPlayer() {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const { settings } = useSettings();
  const videoRef = useRef<VideoView>(null);

  const player = usePlayback((s) => s.player);
  const full = usePlayback((s) => s.mode === 'full');
  const pip = usePlayback((s) => s.pip);
  const isPlaying = usePlayback((s) => s.isPlaying);
  const loadingText = usePlayback((s) => s.loadingText);
  const fatal = usePlayback((s) => s.fatal);
  const caption = usePlayback((s) => s.caption);
  const watch = usePlayback((s) => s.watch);
  const time = usePlayback((s) => s.time);
  const upNext = usePlayback((s) => s.upNext);
  const [surface, setSurface] = useState(0);
  const rendered = useRef<typeof watch>(null);
  const recovered = useRef<typeof watch>(null);

  // A landscape transition can leave Android playing audio with no attached picture.
  // Reattach the view once, keeping the same stream, position and audio session.
  useEffect(() => {
    if (Platform.OS !== 'android' || !full || pip || !watch || !isPlaying) return;
    const timer = setTimeout(() => {
      if (rendered.current === watch || recovered.current === watch) return;
      recovered.current = watch;
      setSurface(value => value + 1);
    }, 4000);
    return () => clearTimeout(timer);
  }, [full, pip, watch, isPlaying]);

  // ---- Controls visibility ----
  const [visible, setVisible] = useState(true);
  const [locked, setLocked] = useState(false);
  const [lockHint, setLockHint] = useState(false);
  const [panel, setPanel] = useState<null | 'subs' | 'settings' | 'episodes'>(null);
  const [fit, setFit] = useState<'contain' | 'cover'>('contain');
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const poke = () => {
    setVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setVisible(false), 4000);
  };
  const closePanel = () => {
    setPanel(null);
    poke();
  };

  // Auto-hide while playing; controls always stay up while paused
  useEffect(() => {
    if (!isPlaying) return;
    hideTimer.current = setTimeout(() => setVisible(false), 4000);
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [isPlaying]);
  const controlsUp = visible || !isPlaying;

  const opacity = useSharedValue(1);
  useEffect(() => {
    const target = controlsUp && !locked ? 1 : 0;
    opacity.set(reduceMotion ? target : withTiming(target, { duration: 180 }));
  }, [controlsUp, locked, reduceMotion, opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const showControls = controlsUp && !locked && !pip;

  // ---- Taps: single toggles controls, double-tap a side seeks (taps add up) ----
  const tap = useRef<{ t: number; side: 'l' | 'r'; timer?: ReturnType<typeof setTimeout> }>({ t: 0, side: 'l' });
  const [ripple, setRipple] = useState<{ side: 'l' | 'r'; amount: number; key: number } | null>(null);
  const rippleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onTap = (side: 'l' | 'r') => {
    if (locked) {
      setLockHint(true);
      setTimeout(() => setLockHint(false), 2500);
      return;
    }
    const now = Date.now();
    const prev = tap.current;
    const chaining = ripple && ripple.side === side;
    if ((now - prev.t < 300 && prev.side === side) || chaining) {
      if (prev.timer) clearTimeout(prev.timer);
      tap.current = { t: now, side };
      playback.seekBy(side === 'l' ? -10 : 10);
      setRipple((r) => ({ side, amount: (r && r.side === side ? r.amount : 0) + 10, key: now }));
      if (rippleTimer.current) clearTimeout(rippleTimer.current);
      rippleTimer.current = setTimeout(() => setRipple(null), 700);
      return;
    }
    const timer = setTimeout(() => (controlsUp && isPlaying ? setVisible(false) : poke()), 300);
    tap.current = { t: now, side, timer };
  };

  // ---- Vertical swipes: left half = brightness, right half = volume ----
  const { width, height } = useWindowDimensions();
  const [level, setLevel] = useState<{ kind: 'brightness' | 'volume'; value: number } | null>(null);
  const swipe = useRef<{ kind: 'brightness' | 'volume'; base: number }>({ kind: 'volume', base: 0 });
  const levelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pan = usePanGesture({
    enabled: !locked,
    runOnJS: true,
    activeOffsetY: [-12, 12], // vertical drags only; taps and double-taps still reach the layer below
    failOffsetX: [-24, 24],
    onActivate: (e) => {
      const kind = e.x < width / 2 ? 'brightness' : 'volume';
      swipe.current = { kind, base: kind === 'brightness' ? Vault.getBrightness() : Vault.getVolume() };
      if (levelTimer.current) clearTimeout(levelTimer.current);
    },
    onUpdate: (e) => {
      const { kind, base } = swipe.current;
      // Dragging across ~60% of the screen height covers the whole range
      const value = Math.min(1, Math.max(0, base - e.translationY / (height * 0.6)));
      if (kind === 'brightness') Vault.setBrightness(value).catch(() => {});
      else Vault.setVolume(value);
      setLevel({ kind, value });
    },
    onDeactivate: () => {
      levelTimer.current = setTimeout(() => setLevel(null), 700);
    },
  });

  const inIntro =
    !!watch && watch.intro.end > watch.intro.start && time >= watch.intro.start && time < watch.intro.end - 1;

  if (!player || !full) return null;

  return (
    <View style={styles.root}>
      <VideoView
        key={surface}
        ref={videoRef}
        player={player}
        surfaceType="textureView"
        useExoShutter
        onFirstFrameRender={() => { rendered.current = watch; }}
        style={StyleSheet.absoluteFill}
        nativeControls={false}
        contentFit={fit}
        allowsPictureInPicture
        startsPictureInPictureAutomatically
        onPictureInPictureStart={() => playback.setPip(true)}
        onPictureInPictureStop={() => playback.setPip(false)}
      />

      {pip ? null : (
        <>
          {/* Gesture layer: taps toggle controls / seek, vertical swipes set brightness and volume */}
          <GestureDetector gesture={pan}>
            <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
              <Pressable style={{ flex: 1 }} onPress={() => onTap('l')} accessible={false} />
              <Pressable style={{ flex: 1 }} onPress={() => onTap('r')} accessible={false} />
            </View>
          </GestureDetector>

          {ripple ? (
            <Animated.View
              key={ripple.key}
              pointerEvents="none"
              entering={ZoomIn.duration(160).reduceMotion(ReduceMotion.System)}
              exiting={FadeOut.duration(200).reduceMotion(ReduceMotion.System)}
              style={[styles.ripple, ripple.side === 'l' ? { left: '12%' } : { right: '12%' }]}>
              <PlayerIcon name={ripple.side === 'l' ? 'rewind' : 'fast-forward'} size={28} color="#fff" />
              <Text style={styles.rippleText}>{ripple.amount}s</Text>
            </Animated.View>
          ) : null}

          {level ? (
            <Animated.View
              pointerEvents="none"
              entering={FadeIn.duration(120).reduceMotion(ReduceMotion.System)}
              exiting={FadeOut.duration(200).reduceMotion(ReduceMotion.System)}
              style={[styles.level, { top: insets.top + space.xl }]}>
              <PlayerIcon name={levelIcon(level.kind, level.value)} size={22} color="#fff" />
              <View style={styles.levelTrack}>
                <View style={[styles.levelFill, { width: `${level.value * 100}%` }]} />
              </View>
              <Text style={styles.levelText}>{Math.round(level.value * 100)}</Text>
            </Animated.View>
          ) : null}

          {caption ? (
            <View pointerEvents="none" style={[styles.captionWrap, { bottom: insets.bottom + (showControls ? 118 : 30) }]}>
              <Text style={styles.caption}>{caption}</Text>
            </View>
          ) : null}

          {loadingText && !fatal ? (
            <View pointerEvents="none" style={styles.center}>
              <ActivityIndicator size="large" color={colors.accent} />
              <Text style={styles.loadingText}>{loadingText}</Text>
            </View>
          ) : null}

          {fatal ? <FatalState message={fatal} /> : null}

          <Animated.View style={[StyleSheet.absoluteFill, fade]} pointerEvents={showControls ? 'box-none' : 'none'}>
            <TopBar
              insetLeft={insets.left}
              insetRight={insets.right}
              insetTop={insets.top}
              onPip={() => videoRef.current?.startPictureInPicture().catch(() => {})}
              onPanel={(p) => {
                setPanel(p);
                poke();
              }}
            />
            {!loadingText && !fatal ? <Transport onInteract={poke} /> : null}
            <BottomBar
              insets={insets}
              fit={fit}
              onFit={() => {
                setFit((f) => (f === 'contain' ? 'cover' : 'contain'));
                poke();
              }}
              onLock={() => {
                setLocked(true);
                setLockHint(true);
                setTimeout(() => setLockHint(false), 2500);
              }}
              onSettings={() => setPanel('settings')}
              onInteract={poke}
            />
          </Animated.View>

          {/* Locked: only an unlock button, shown on tap */}
          {locked && lockHint ? (
            <Animated.View
              entering={FadeIn.duration(150).reduceMotion(ReduceMotion.System)}
              style={[styles.unlock, { left: insets.left + space.xl }]}>
              <Pressable
                onPress={() => {
                  setLocked(false);
                  poke();
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Unlock controls"
                style={styles.unlockBtn}>
                <PlayerIcon name="unlock" size={22} color="#fff" />
                <Text style={styles.unlockText}>Tap to unlock</Text>
              </Pressable>
            </Animated.View>
          ) : null}

          {/* Skip intro stays visible even with controls hidden */}
          {!settings.autoSkip && inIntro && !locked ? (
            <Pressable
              onPress={() => playback.seekTo(watch!.intro.end)}
              accessibilityRole="button"
              style={[styles.pill, { right: insets.right + space.xl, bottom: insets.bottom + 120 }]}>
              <Text style={styles.pillText}>Skip intro</Text>
              <PlayerIcon name="skip-next" size={18} color="#111" />
            </Pressable>
          ) : null}

          {upNext !== null && !locked ? <UpNextCard insetRight={insets.right} insetBottom={insets.bottom} /> : null}
        </>
      )}

      <SubtitlesSheet visible={panel === 'subs'} onClose={closePanel} />
      <SettingsSheet visible={panel === 'settings'} onClose={closePanel} />
      <EpisodesSheet visible={panel === 'episodes'} onClose={closePanel} />
    </View>
  );
}

// ---------- pieces ----------

function TopBar({
  insetLeft,
  insetRight,
  insetTop,
  onPip,
  onPanel,
}: {
  insetLeft: number;
  insetRight: number;
  insetTop: number;
  onPip: () => void;
  onPanel: (p: 'subs' | 'episodes') => void;
}) {
  const animeTitle = usePlayback((s) => s.animeTitle);
  const episodeTitle = usePlayback((s) => s.episodeTitle);
  const session = usePlayback((s) => s.session);
  const provider = usePlayback((s) => s.watch?.provider);
  const subOn = usePlayback((s) => s.subIndex >= 0);

  return (
    <LinearGradient colors={['rgba(0,0,0,0.8)', 'rgba(0,0,0,0)']} style={styles.topGradient} pointerEvents="box-none">
      <View style={[styles.topBar, { paddingTop: insetTop + space.sm, paddingLeft: insetLeft + space.md, paddingRight: insetRight + space.md }]}>
        <IconButton icon="minimize" label="Minimize player" size={30} onPress={() => router.back()} />
        <View style={{ flex: 1, paddingHorizontal: space.sm }}>
          <Text style={styles.topTitle} numberOfLines={1}>
            {animeTitle}
          </Text>
          <Text style={styles.topSub} numberOfLines={1}>
            Episode {session?.ep} · {episodeTitle}
          </Text>
          <View style={styles.badges}>
            <Text style={styles.badge}>{session?.audio.toUpperCase()}</Text>
            {provider ? <Text style={styles.badge}>{provider === 'downloaded' ? 'OFFLINE' : provider.toUpperCase()}</Text> : null}
          </View>
        </View>
        <IconButton icon="pip" label="Picture in picture" onPress={onPip} />
        <IconButton
          icon={subOn ? 'subtitles-on' : 'subtitles-off'}
          label="Subtitles"
          active={subOn}
          onPress={() => onPanel('subs')}
        />
        <IconButton icon="episodes" label="Episodes" onPress={() => onPanel('episodes')} />
      </View>
    </LinearGradient>
  );
}

function Transport({ onInteract }: { onInteract: () => void }) {
  const isPlaying = usePlayback((s) => s.isPlaying);
  const hasPrev = usePlayback((s) => s.navIndex > 0);
  const hasNext = usePlayback((s) => s.navIndex >= 0 && s.navIndex < s.nav.length - 1);
  const act = (fn: () => void) => () => {
    fn();
    onInteract();
  };
  return (
    <View style={styles.transport} pointerEvents="box-none">
      <IconButton icon="skip-previous" label="Previous episode" size={30} disabled={!hasPrev} onPress={act(playback.prev)} />
      <IconButton icon="rewind-10" label="Back 10 seconds" caption="10" onPress={act(() => playback.seekBy(-10))} />
      <Pressable
        onPress={act(playback.togglePlay)}
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
        style={({ pressed }) => [styles.playBtn, pressed && { opacity: 0.8 }]}>
        <PlayerIcon name={isPlaying ? 'pause' : 'play'} size={37} color="#111" />
      </Pressable>
      <IconButton icon="forward-10" label="Forward 10 seconds" caption="10" onPress={act(() => playback.seekBy(10))} />
      <IconButton icon="skip-next" label="Next episode" size={30} disabled={!hasNext} onPress={act(playback.next)} />
    </View>
  );
}

function BottomBar({
  insets,
  fit,
  onFit,
  onLock,
  onSettings,
  onInteract,
}: {
  insets: { left: number; right: number; bottom: number };
  fit: 'contain' | 'cover';
  onFit: () => void;
  onLock: () => void;
  onSettings: () => void;
  onInteract: () => void;
}) {
  const rate = usePlayback((s) => s.rate);
  const maxHeight = usePlayback((s) => s.maxHeight);
  const next = usePlayback((s) => s.nav[s.navIndex + 1]);

  return (
    <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.85)']} style={styles.bottomGradient} pointerEvents="box-none">
      <View style={{ paddingLeft: insets.left + space.lg, paddingRight: insets.right + space.lg, paddingBottom: insets.bottom + space.xs }}>
        <SeekBar onInteract={onInteract} />
        <View style={styles.bottomRow}>
          <IconButton icon="lock" label="Lock controls" onPress={onLock} />
          <IconButton
            icon={fit === 'contain' ? 'fill' : 'fit'}
            label={fit === 'contain' ? 'Fill screen' : 'Fit to screen'}
            active={fit === 'cover'}
            onPress={onFit}
          />
          <Pressable onPress={onSettings} hitSlop={4} accessibilityRole="button" accessibilityLabel="Playback settings" style={styles.chip}>
            <PlayerIcon name="settings" size={16} color="#fff" />
            <Text style={styles.chipText}>
              {rate === 1 ? '1×' : `${rate}×`} · {maxHeight ? `${maxHeight}p` : 'Auto'}
            </Text>
          </Pressable>
          <View style={{ flex: 1 }} />
          {next ? (
            <Pressable
              onPress={() => playback.next()}
              accessibilityRole="button"
              accessibilityLabel={`Next episode, ${next.number}`}
              style={styles.nextPill}>
              <Text style={styles.nextText} numberOfLines={1}>
                Next · E{next.number}
              </Text>
              <PlayerIcon name="skip-next" size={18} color="#fff" />
            </Pressable>
          ) : null}
        </View>
      </View>
    </LinearGradient>
  );
}

function SeekBar({ onInteract }: { onInteract: () => void }) {
  const time = usePlayback((s) => s.time);
  const duration = usePlayback((s) => s.duration);
  const buffered = usePlayback((s) => s.buffered);
  const watch = usePlayback((s) => s.watch);
  const [scrub, setScrub] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(false);
  const width = useRef(1);

  const frac = (x: number) => Math.max(0, Math.min(1, x / width.current));
  const shown = scrub !== null ? scrub * duration : time;
  const pct = (v: number) => (duration > 0 ? `${Math.min(100, (v / duration) * 100)}%` : '0%') as `${number}%`;

  const mark = (range?: { start: number; end: number }) =>
    range && range.end > range.start && duration > 0 ? (
      <View style={[styles.mark, { left: pct(range.start), width: pct(range.end - range.start) }]} />
    ) : null;

  return (
    <View>
      <View style={styles.timeRow}>
        <Text style={styles.time}>{formatTime(shown)}</Text>
        <Pressable onPress={() => setRemaining((r) => !r)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Toggle remaining time">
          <Text style={styles.time}>{remaining ? `-${formatTime(Math.max(0, duration - shown))}` : formatTime(duration)}</Text>
        </Pressable>
      </View>
      <View
        style={styles.barHit}
        onLayout={(e) => (width.current = e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => duration > 0}
        onMoveShouldSetResponder={() => duration > 0}
        onResponderGrant={(e) => {
          setScrub(frac(e.nativeEvent.locationX));
          onInteract();
        }}
        onResponderMove={(e) => setScrub(frac(e.nativeEvent.locationX))}
        onResponderRelease={() => {
          if (scrub !== null) playback.seekTo(scrub * duration);
          setScrub(null);
          onInteract();
        }}
        accessibilityRole="adjustable"
        accessibilityLabel="Seek"
        accessibilityValue={{ text: `${formatTime(time)} of ${formatTime(duration)}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => playback.seekBy(e.nativeEvent.actionName === 'increment' ? 10 : -10)}>
        <View style={[styles.barTrack, scrub !== null && styles.barTrackActive]} pointerEvents="none">
          <View style={[styles.barBuffered, { width: pct(buffered) }]} />
          {mark(watch?.intro)}
          {mark(watch?.outro)}
          <View style={[styles.barFill, { width: pct(shown) }]} />
        </View>
        <View pointerEvents="none" style={[styles.thumb, { left: pct(shown) }, scrub !== null && styles.thumbActive]} />
        {scrub !== null ? (
          <View pointerEvents="none" style={[styles.scrubBubble, { left: pct(shown) }]}>
            <Text style={styles.scrubText}>{formatTime(shown)}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function UpNextCard({ insetRight, insetBottom }: { insetRight: number; insetBottom: number }) {
  const upNext = usePlayback((s) => s.upNext) ?? 0;
  const next = usePlayback((s) => s.nav[s.navIndex + 1]);
  const cover = usePlayback((s) => s.cover);
  if (!next) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)}
      exiting={FadeOut.duration(150).reduceMotion(ReduceMotion.System)}
      accessibilityLiveRegion="polite"
      style={[styles.upNext, { right: insetRight + space.xl, bottom: insetBottom + 120 }]}>
      <Image source={cover} style={styles.upNextImage} contentFit="cover" />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.upNextLabel}>Up next in {upNext}s</Text>
        <Text style={styles.upNextTitle} numberOfLines={2}>
          Episode {next.number} · {next.title}
        </Text>
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.xs }}>
          <Button label="Play now" icon="play" onPress={() => playback.next()} style={styles.upNextBtn} />
          <Button label="Cancel" variant="ghost" onPress={playback.cancelUpNext} style={styles.upNextBtn} />
        </View>
      </View>
    </Animated.View>
  );
}

function FatalState({ message }: { message: string }) {
  return (
    <View style={styles.center}>
      <PlayerIcon name="error" size={40} color={colors.muted} />
      <Text style={styles.msg}>{message}</Text>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Button label="Retry" icon="refresh" onPress={playback.retry} />
        <Button label="Close" icon="close" variant="ghost" onPress={() => {
          playback.close();
          router.back();
        }} />
      </View>
    </View>
  );
}

// ---------- sheets ----------

function SubtitlesSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const subtitles = usePlayback((s) => s.subtitles);
  const subIndex = usePlayback((s) => s.subIndex);
  const pick = (i: number) => {
    playback.setSubtitle(i);
    onClose();
  };
  return (
    <SideSheet visible={visible} title="Subtitles" onClose={onClose}>
      {subtitles.length ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="Subtitle tracks" style={styles.subtitleGroup}>
          {[{ label: 'Off', url: '' }, ...subtitles].map((track, position) => {
            const index = position - 1;
            const selected = index === subIndex;
            return (
              <Pressable
                key={`${track.url}:${index}`}
                onPress={() => pick(index)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={({ pressed }) => [styles.subtitleRow, position > 0 && styles.subtitleDivider,
                  selected && styles.drawerSelected, pressed && styles.drawerPressed]}>
                <PlayerIcon name={index === -1 ? 'subtitles-off' : 'subtitles-on'} size={20} color={selected ? colors.accent : colors.muted} />
                <Text style={[styles.drawerTitle, styles.subtitleLabel]}>{track.label || `Track ${position}`}</Text>
                <View style={styles.drawerIndicator}>
                  {selected && <PlayerIcon name="check" size={20} color={colors.accent} />}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={styles.drawerEmpty}>
          <PlayerIcon name="subtitles-off" size={28} color={colors.muted} />
          <Text style={styles.drawerEmptyText}>No subtitles available for this playback source.</Text>
        </View>
      )}
    </SideSheet>
  );
}

function SettingsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  useEffect(() => {
    if (visible) playback.requestQualities();
  }, [visible]);
  const rate = usePlayback((s) => s.rate);
  const maxHeight = usePlayback((s) => s.maxHeight);
  const candidates = usePlayback((s) => s.candidates);
  const failed = usePlayback((s) => s.failed);
  const provider = usePlayback((s) => s.watch?.provider);
  const isDownloaded = usePlayback((s) => s.isDownloaded);
  const canSwitchAudio = usePlayback((s) => s.canSwitchAudio);
  const session = usePlayback((s) => s.session);
  const qualities = usePlayback((s) => s.qualities);
  const qualitiesLoading = usePlayback((s) => s.qualitiesLoading);

  return (
    <SideSheet visible={visible} title="Playback" onClose={onClose}>
      <Text style={styles.section}>Quality</Text>
      <Option label="Auto" hint="adjusts to your connection" active={maxHeight === null} onPress={() => playback.setQuality(null)} />
      {qualities.map((q) => (
        <Option
          key={q.quality}
          label={`${q.quality}p`}
          sub={q.providers.join(' · ')}
          active={maxHeight === q.quality}
          onPress={() => {
            playback.setQuality(q.quality);
            onClose();
          }}
        />
      ))}
      {qualitiesLoading ? <Text style={styles.sheetNote}>Checking every server for available qualities…</Text> : null}
      {!qualitiesLoading && !qualities.length ? (
        <Text style={styles.sheetNote}>These servers do not list their qualities; Auto picks the best one.</Text>
      ) : null}

      <Text style={styles.section}>Speed</Text>
      <View style={styles.chips}>
        {SPEEDS.map((r) => (
          <Choice key={r} label={r === 1 ? 'Normal' : `${r}×`} active={Math.abs(rate - r) < 0.01} onPress={() => playback.setRate(r)} />
        ))}
      </View>

      {canSwitchAudio && session ? (
        <>
          <Text style={styles.section}>Audio</Text>
          <View style={styles.chips}>
            <Choice label="Japanese (Sub)" active={session.audio === 'sub'} onPress={() => session.audio !== 'sub' && playback.goTo(session.ep, 'sub')} />
            <Choice label="English (Dub)" active={session.audio === 'dub'} onPress={() => session.audio !== 'dub' && playback.goTo(session.ep, 'dub')} />
          </View>
        </>
      ) : null}

      <Text style={styles.section}>Server</Text>
      {isDownloaded ? (
        <Option
          label="Downloaded (offline)"
          active={provider === 'downloaded'}
          onPress={() => {
            playback.selectDownloaded();
            onClose();
          }}
        />
      ) : null}
      {candidates.map((p) => (
        <Option
          key={p}
          label={p}
          hint={failed.includes(p) ? 'failed' : undefined}
          active={provider === p}
          onPress={() => {
            playback.selectServer(p);
            onClose();
          }}
        />
      ))}
    </SideSheet>
  );
}

function EpisodesSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const nav = usePlayback((s) => s.nav);
  const navIndex = usePlayback((s) => s.navIndex);
  const title = usePlayback((s) => s.animeTitle);
  const { fontScale } = useWindowDimensions();
  const rowHeight = Math.max(78, Math.ceil((font.footnote.lineHeight + font.subhead.lineHeight * 2) * fontScale) + space.md * 2);
  return (
    <SideSheet visible={visible} title="Episodes" subtitle={title} scroll={false} onClose={onClose}>
      {visible && <FlatList
        data={nav}
        extraData={navIndex}
        keyExtractor={(e) => String(e.number)}
        initialScrollIndex={navIndex > 0 ? Math.max(0, navIndex - 1) : undefined}
        getItemLayout={(_, index) => ({ length: rowHeight, offset: rowHeight * index, index })}
        contentContainerStyle={styles.episodeList}
        initialNumToRender={8}
        windowSize={5}
        ListEmptyComponent={<Text style={styles.drawerEmptyText}>No episodes available for this audio track.</Text>}
        renderItem={({ item, index }) => {
          const selected = index === navIndex;
          const episodeLabel = `Episode ${item.number}`;
          return (
            <Pressable
              onPress={() => {
                onClose();
                if (!selected) playback.goTo(item.number);
              }}
              accessibilityRole="button"
              accessibilityLabel={[episodeLabel, item.title, selected ? 'Current episode' : null].filter(Boolean).join(', ')}
              accessibilityState={{ selected }}
              style={({ pressed }) => [styles.episodeDrawerRow, { height: rowHeight },
                selected && styles.drawerSelected, pressed && styles.drawerPressed]}>
              <View style={styles.episodeDrawerImage}>
                <PlayerIcon name="play" size={20} color={selected ? colors.accent : colors.muted} />
                {item.image ? <Image source={item.image} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={item.image} /> : null}
              </View>
              <View style={styles.episodeDrawerText}>
                <Text numberOfLines={1} style={[styles.episodeDrawerMeta, selected && styles.drawerAccent]}>
                  {episodeLabel}{selected ? ' · Current' : ''}
                </Text>
                {item.title && item.title !== episodeLabel ? <Text numberOfLines={2} style={styles.drawerTitle}>{item.title}</Text> : null}
              </View>
              <View style={styles.drawerIndicator}>
                {selected && <PlayerIcon name="check" size={20} color={colors.accent} />}
              </View>
            </Pressable>
          );
        }}
      />}
    </SideSheet>
  );
}

// ---------- primitives ----------

function levelIcon(kind: 'brightness' | 'volume', value: number): PlayerIconName {
  if (kind === 'brightness') return value < 0.34 ? 'brightness-low' : value < 0.67 ? 'brightness-medium' : 'brightness-high';
  return value === 0 ? 'volume-off' : value < 0.5 ? 'volume-down' : 'volume-up';
}

function IconButton({
  icon,
  label,
  caption,
  onPress,
  size = 24,
  disabled,
  active,
}: {
  icon: PlayerIconName;
  label: string;
  caption?: string;
  onPress: () => void;
  size?: number;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={2} // 48dp target without overlapping neighbours
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: !!active }}
      style={({ pressed }) => [styles.iconBtn, pressed && styles.iconPressed, disabled && { opacity: 0.3 }]}>
      <PlayerIcon name={icon} size={size} color={active ? colors.accent : '#fff'} />
      {caption ? <Text style={styles.transportCaption}>{caption}</Text> : null}
    </Pressable>
  );
}

function Choice({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.choice, active && styles.choiceActive]}>
      <Text style={[styles.choiceText, active && { color: colors.accent }]}>{label}</Text>
    </Pressable>
  );
}

function Option({
  label,
  active,
  hint,
  sub,
  onPress,
}: {
  label: string;
  active?: boolean;
  /** Short note on the right (e.g. "failed") */
  hint?: string;
  /** Second line under the label */
  sub?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={({ pressed }) => [styles.option, sub ? styles.optionTall : null, pressed && { backgroundColor: colors.surfaceAlt }]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.optionText, active && { color: colors.accent, fontWeight: '700' }]} numberOfLines={1}>
          {label}
        </Text>
        {sub ? (
          <Text style={styles.optionSub} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {hint ? <Text style={hint === 'failed' ? styles.optionHint : styles.optionNote}>{hint}</Text> : null}
      {active ? <PlayerIcon name="check" size={18} color={colors.accent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: space.md },
  msg: { color: colors.text, fontSize: 15, textAlign: 'center', paddingHorizontal: space.xl },
  loadingText: { color: colors.muted, fontSize: 13 },

  topGradient: { position: 'absolute', top: 0, left: 0, right: 0, height: 150 },
  topBar: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xs },
  topTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  topSub: { color: 'rgba(255,255,255,0.75)', fontSize: 13, marginTop: 2 },
  badges: { flexDirection: 'row', gap: 6, marginTop: 6 },
  badge: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.16)',
    overflow: 'hidden',
  },

  transport: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
  },
  transportCaption: { color: '#fff', fontSize: 12, lineHeight: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  playBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.94)',
  },

  bottomGradient: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 60 },
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  chipText: { color: '#fff', fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  nextPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  nextText: { color: '#fff', fontSize: 14, fontWeight: '700' },

  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: '#fff', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  barHit: { height: 32, justifyContent: 'center' },
  barTrack: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  barTrackActive: { height: 7, borderRadius: 4 },
  barBuffered: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: 'rgba(255,255,255,0.35)' },
  barFill: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: colors.accent },
  mark: { position: 'absolute', top: 0, bottom: 0, backgroundColor: 'rgba(255,214,102,0.55)' },
  thumb: { position: 'absolute', width: 14, height: 14, borderRadius: 7, marginLeft: -7, backgroundColor: colors.accent },
  thumbActive: { width: 22, height: 22, borderRadius: 11, marginLeft: -11 },
  scrubBubble: {
    position: 'absolute',
    bottom: 30,
    marginLeft: -32,
    width: 64,
    alignItems: 'center',
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(0,0,0,0.8)',
  },
  scrubText: { color: '#fff', fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },

  captionWrap: { position: 'absolute', left: 60, right: 60, alignItems: 'center' },
  caption: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: '#000',
    textShadowRadius: 4,
    textShadowOffset: { width: 0, height: 1 },
    backgroundColor: 'rgba(0,0,0,0.35)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },

  level: {
    position: 'absolute',
    alignSelf: 'center',
    width: 240,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  levelTrack: { flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
  levelFill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
  levelText: { width: 28, color: '#fff', fontSize: 13, fontWeight: '700', textAlign: 'right', fontVariant: ['tabular-nums'] },
  ripple: {
    position: 'absolute',
    top: '38%',
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  rippleText: { color: '#fff', fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },

  unlock: { position: 'absolute', top: '44%' },
  unlockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 48,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  unlockText: { color: '#fff', fontWeight: '700' },

  pill: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    paddingHorizontal: space.lg,
    height: 44,
    borderRadius: radius.pill,
  },
  pillText: { color: '#111', fontWeight: '800', fontSize: 14 },

  upNext: {
    position: 'absolute',
    width: 360,
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(18,19,26,0.94)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  upNextImage: { width: 72, height: 102, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  upNextLabel: { color: colors.accent, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  upNextTitle: { color: '#fff', fontSize: 14, fontWeight: '700' },
  upNextBtn: { height: 38, paddingHorizontal: space.md },

  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  iconPressed: { backgroundColor: 'rgba(255,255,255,0.15)' },

  section: { color: colors.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase', marginTop: space.md, marginBottom: space.sm, paddingHorizontal: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm, rowGap: space.md, paddingHorizontal: space.sm },
  choice: { height: 36, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  choiceActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  choiceText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  sheetNote: { color: colors.muted, fontSize: 13, padding: space.sm },
  episodeList: { paddingHorizontal: space.md, paddingVertical: space.sm },
  episodeDrawerRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, borderRadius: radius.lg },
  episodeDrawerImage: { width: 80, height: 46, overflow: 'hidden', borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  episodeDrawerText: { flex: 1, gap: 2 },
  episodeDrawerMeta: { color: colors.muted, ...font.footnote, fontVariant: ['tabular-nums'] },
  drawerTitle: { flexShrink: 1, color: colors.text, ...font.subhead, fontWeight: '600' },
  drawerAccent: { color: colors.accent },
  drawerSelected: { backgroundColor: colors.accentSoft },
  drawerPressed: { opacity: 0.7 },
  drawerIndicator: { width: 24, alignItems: 'center', justifyContent: 'center' },
  subtitleGroup: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.bg },
  subtitleRow: { minHeight: 56, paddingHorizontal: space.lg, paddingVertical: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.md },
  subtitleDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  subtitleLabel: { flex: 1 },
  drawerEmpty: { padding: space.lg, gap: space.md, alignItems: 'center' },
  drawerEmptyText: { color: colors.muted, ...font.subhead, textAlign: 'center' },
  option: { height: 48, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, borderRadius: radius.sm },
  optionTall: { height: 58 },
  optionText: { color: colors.text, fontSize: 15, textTransform: 'capitalize' },
  optionSub: { color: colors.muted, fontSize: 12, marginTop: 2, textTransform: 'capitalize' },
  optionNote: { color: colors.muted, fontSize: 12 },
  optionHint: { color: colors.danger, fontSize: 12 },
});
