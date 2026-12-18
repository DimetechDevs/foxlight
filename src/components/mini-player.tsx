import { router } from 'expo-router';
import { VideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { PlayerIcon, PlayerIconName } from '@/components/player-icon';
import { TAB_BAR_HEIGHT } from '@/components/tab-bar';
import { getPlayback, playback, usePlayback } from '@/lib/playback';
import { colors, radius, space } from '@/lib/theme';

const MIN_SCALE = 0.65;
const MAX_SCALE = 1.6;
const SIZE_STEPS = [0.75, 1, 1.45];
const MARGIN = 12;
const TAB_BAR = TAB_BAR_HEIGHT + 8; // stay clear of the tab bar
const SPRING = { damping: 20, stiffness: 220, mass: 0.7 };

// Where the window was left, so it reappears in the same spot and size
const memory = { x: -1, y: -1, scale: 1 };

/** Floating, draggable, pinch-resizable player shown while browsing. */
export function MiniPlayer() {
  const mode = usePlayback((s) => s.mode);
  const hasSession = usePlayback((s) => s.session !== null);
  const player = usePlayback((s) => s.player);
  if (!hasSession || mode !== 'mini' || !player) return null;
  return <MiniWindow player={player} />;
}

function MiniWindow({ player }: { player: VideoPlayer }) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  // At the app root the bottom inset can read as 0 on 3-button navigation; assume a nav bar
  const insets = { ...safe, bottom: Math.max(safe.bottom, 48) };
  const reduceMotion = useReducedMotion();
  const baseW = Math.min(screenW * 0.5, 280);

  const minX = MARGIN + insets.left;
  const minY = MARGIN + insets.top;
  const maxXFor = (scale: number) => screenW - baseW * scale - MARGIN - insets.right;
  const maxYFor = (scale: number) => screenH - (baseW * scale * 9) / 16 - TAB_BAR - insets.bottom;

  const scale = useSharedValue(memory.scale);
  const x = useSharedValue(memory.x >= 0 ? memory.x : maxXFor(memory.scale));
  const y = useSharedValue(memory.y >= 0 ? memory.y : maxYFor(memory.scale));
  const start = useSharedValue({ x: 0, y: 0, scale: 1 });

  // The window first mounts while the full-screen player is still landscape; when the
  // screen rotates (or resizes), pull it back inside the visible area, docked to its side
  useEffect(() => {
    const s = scale.get();
    const maxX = maxXFor(s);
    const maxY = maxYFor(s);
    const dockRight = memory.x < 0 || x.get() + (baseW * s) / 2 >= screenW / 2;
    const nx = dockRight ? maxX : minX;
    const ny = memory.y < 0 ? maxY : Math.min(maxY, Math.max(minY, y.get()));
    x.set(nx);
    y.set(ny);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenW, screenH]);

  const remember = (nx: number, ny: number, ns: number) => {
    memory.x = nx;
    memory.y = ny;
    memory.scale = ns;
  };

  /** Snaps to the nearer side, projecting the flick velocity; stays inside the safe bounds. */
  const settle = (vx: number, vy: number) => {
    'worklet';
    const s = scale.get();
    const maxX = screenW - baseW * s - MARGIN - insets.right;
    const maxY = screenH - (baseW * s * 9) / 16 - TAB_BAR - insets.bottom;
    const projectedX = x.get() + vx * 0.15;
    const projectedY = y.get() + vy * 0.15;
    const tx = projectedX + (baseW * s) / 2 < screenW / 2 ? minX : maxX;
    const ty = Math.min(maxY, Math.max(minY, projectedY));
    x.set(reduceMotion ? tx : withSpring(tx, { ...SPRING, velocity: vx }));
    y.set(reduceMotion ? ty : withSpring(ty, { ...SPRING, velocity: vy }));
    scheduleOnRN(remember, tx, ty, s);
  };

  const pan = usePanGesture({
    minDistance: 6,
    onActivate: () => {
      'worklet';
      start.set({ x: x.get(), y: y.get(), scale: scale.get() });
    },
    onUpdate: (e) => {
      'worklet';
      x.set(start.get().x + e.translationX);
      y.set(start.get().y + e.translationY);
    },
    onDeactivate: (e) => {
      'worklet';
      settle(e.velocityX, e.velocityY);
    },
  });

  const pinch = usePinchGesture({
    onActivate: () => {
      'worklet';
      start.set({ x: x.get(), y: y.get(), scale: scale.get() });
    },
    onUpdate: (e) => {
      'worklet';
      scale.set(Math.min(MAX_SCALE, Math.max(MIN_SCALE, start.get().scale * e.scale)));
    },
    onDeactivate: () => {
      'worklet';
      settle(0, 0);
    },
  });

  const gesture = useSimultaneousGestures(pan, pinch);

  const frame = useAnimatedStyle(() => {
    const w = baseW * scale.get();
    return { left: x.get(), top: y.get(), width: w, height: (w * 9) / 16 };
  });

  /** Button alternative to pinching: small → medium → large. */
  const cycleSize = () => {
    const current = scale.get();
    const next = SIZE_STEPS.find((s) => s > current + 0.01) ?? SIZE_STEPS[0];
    const nx = Math.min(x.get(), maxXFor(next));
    const ny = Math.min(Math.max(minY, y.get()), maxYFor(next));
    // Keep a right-docked window docked to the right while it grows or shrinks
    const dockRight = x.get() + (baseW * current) / 2 >= screenW / 2;
    const fx = dockRight ? maxXFor(next) : Math.max(minX, nx);
    scale.set(reduceMotion ? next : withSpring(next, SPRING));
    x.set(reduceMotion ? fx : withSpring(fx, SPRING));
    y.set(reduceMotion ? ny : withSpring(ny, SPRING));
    remember(fx, ny, next);
  };

  const pip = usePlayback((s) => s.pip);
  const isPlaying = usePlayback((s) => s.isPlaying);
  const loading = usePlayback((s) => s.loadingText !== null);
  const fatal = usePlayback((s) => s.fatal);
  const progress = usePlayback((s) => (s.duration > 0 ? s.time / s.duration : 0));
  const title = usePlayback((s) => (s.session ? `E${s.session.ep} · ${s.episodeTitle}` : ''));

  const [controls, setControls] = useState(false);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showControls = () => {
    setControls(true);
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => setControls(false), 3000);
  };
  useEffect(() => () => {
    if (hide.current) clearTimeout(hide.current);
  }, []);

  const expand = () => {
    const s = getPlayback().session;
    if (!s) return;
    playback.setMode('full');
    router.push({ pathname: '/watch', params: { id: String(s.id), ep: String(s.ep), audio: s.audio } });
  };

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[styles.window, frame]}>
        <VideoView
          player={player}
          surfaceType="textureView"
          useExoShutter
          style={StyleSheet.absoluteFill}
          nativeControls={false}
          contentFit="contain"
          allowsPictureInPicture
          startsPictureInPictureAutomatically
          onPictureInPictureStart={() => playback.setPip(true)}
          onPictureInPictureStop={() => playback.setPip(false)}
        />
        {!pip ? (
          <>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => (controls ? setControls(false) : showControls())}
              accessibilityRole="button"
              accessibilityLabel={controls ? 'Hide mini player controls' : 'Show mini player controls'}
            />
            {loading && !fatal ? (
              <View pointerEvents="none" style={styles.center}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : null}
            {controls || fatal ? (
              <View style={styles.overlay} pointerEvents="box-none">
                <View style={styles.row}>
                  <MiniButton icon="expand" label="Open full screen" onPress={expand} />
                  <Text style={styles.title} numberOfLines={1}>
                    {fatal ? 'Playback failed' : title}
                  </Text>
                  <MiniButton icon="close" label="Close player" onPress={playback.close} />
                </View>
                <View style={styles.middle} pointerEvents="box-none">
                  {!fatal ? (
                    <MiniButton
                      icon={isPlaying ? 'pause' : 'play'}
                      label={isPlaying ? 'Pause' : 'Play'}
                      size={30}
                      onPress={() => {
                        playback.togglePlay();
                        showControls();
                      }}
                    />
                  ) : null}
                </View>
                <View style={[styles.row, { justifyContent: 'flex-end' }]}>
                  <MiniButton icon="resize" label="Change mini player size" onPress={cycleSize} />
                </View>
              </View>
            ) : null}
            <View pointerEvents="none" style={styles.track}>
              <View style={[styles.fill, { width: `${progress * 100}%` }]} />
            </View>
          </>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

function MiniButton({
  icon,
  label,
  onPress,
  size = 20,
}: {
  icon: PlayerIconName;
  label: string;
  onPress: () => void;
  size?: number;
}) {
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} style={styles.button}>
      <PlayerIcon name={icon} size={size} color="#fff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  window: {
    position: 'absolute',
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: '#000',
    elevation: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 },
  middle: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: '#fff', fontSize: 11, fontWeight: '700', paddingHorizontal: space.xs },
  button: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: 'rgba(255,255,255,0.25)' },
  fill: { height: 3, backgroundColor: colors.accent },
});
