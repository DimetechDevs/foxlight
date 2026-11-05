/* eslint-disable react-hooks/immutability, react-hooks/refs, react-hooks/set-state-in-effect -- the engine drives expo-video imperatively; see PlaybackEngine */
import { useEvent, useEventListener } from 'expo';
import { File } from 'expo-file-system';
import { useVideoPlayer, VideoPlayer } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { candidateProviders, fetchWatch, Subtitle, titleOf, useEpisodes, useInfo, WatchData } from './api';
import { showToast } from '@/components/toast';

import {
  downloadId,
  enqueueDownload,
  getDownload,
  keepWatched,
  prepareOfflinePlayback,
  releaseOfflinePlayback,
  removeWatchedLater,
  useDownloads,
} from './downloads';
import { getProgress, saveProgress } from './library';
import { QualityOption, useQualities } from './qualities';
import { AudioPref, useSettings } from './settings';
import { Cue, cueAt, parseSubtitles, pickDefaultSubtitle } from './subtitles';

// One video player for the whole app. The engine below owns the episode logic (server
// fallback, offline playback, progress, skips, subtitles, up-next); screens are just views:
// the full-screen player, the floating mini player, and Android picture-in-picture.

export interface Session {
  id: number;
  ep: number;
  audio: AudioPref;
  preferred?: string;
}

export type PlayerMode = 'full' | 'mini';

export interface PlaybackState {
  session: Session | null;
  mode: PlayerMode;
  player: VideoPlayer | null;
  pip: boolean;

  animeTitle: string;
  cover: string;
  episodeTitle: string;

  watch: WatchData | null;
  status: 'idle' | 'loading' | 'readyToPlay' | 'error';
  isPlaying: boolean;
  time: number;
  duration: number;
  buffered: number;
  loadingText: string | null;
  fatal: string | null;

  candidates: string[];
  failed: string[];
  isDownloaded: boolean;
  /** The same episode exists in the other language (sub ⇄ dub) */
  canSwitchAudio: boolean;

  nav: { number: number; title: string }[];
  navIndex: number;

  subtitles: Subtitle[];
  subIndex: number;
  caption: string;

  rate: number;
  maxHeight: number | null; // null = auto quality
  /** Qualities found across all servers for this episode */
  qualities: QualityOption[];
  qualitiesLoading: boolean;
  /** Seconds until the next episode starts, while the "Up next" card is showing */
  upNext: number | null;
}

const initial: PlaybackState = {
  session: null,
  mode: 'full',
  player: null,
  pip: false,
  animeTitle: '',
  cover: '',
  episodeTitle: '',
  watch: null,
  status: 'idle',
  isPlaying: false,
  time: 0,
  duration: 0,
  buffered: 0,
  loadingText: null,
  fatal: null,
  candidates: [],
  failed: [],
  isDownloaded: false,
  canSwitchAudio: false,
  nav: [],
  navIndex: -1,
  subtitles: [],
  subIndex: -1,
  caption: '',
  rate: 1,
  maxHeight: null,
  qualities: [],
  qualitiesLoading: false,
  upNext: null,
};

// ---------- tiny store ----------

let state: PlaybackState = initial;
const listeners = new Set<() => void>();

function set(patch: Partial<PlaybackState>) {
  let changed = false;
  for (const k in patch) {
    if ((patch as any)[k] !== (state as any)[k]) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function usePlayback<T>(select: (s: PlaybackState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => select(state),
  );
}

export const getPlayback = () => state;

// ---------- actions (forwarded to the mounted engine) ----------

interface EngineActions {
  selectServer(provider: string): void;
  selectDownloaded(): void;
  retry(): void;
  setSubtitle(index: number): void;
  cancelUpNext(): void;
  setQuality(height: number | null): void;
}
let engine: EngineActions | null = null;

export const playback = {
  open(session: Session) {
    const s = state.session;
    if (s && s.id === session.id && s.ep === session.ep && s.audio === session.audio) return;
    set({ ...resetEpisode, session });
  },
  goTo(ep: number, audio?: AudioPref) {
    const s = state.session;
    if (!s) return;
    set({ ...resetEpisode, session: { ...s, ep, audio: audio ?? s.audio, preferred: state.watch?.provider } });
  },
  close() {
    const p = state.player;
    try {
      p?.pause();
      p?.replaceAsync(null).catch(() => {});
    } catch {}
    set({ ...resetEpisode, session: null, mode: 'full' });
  },
  setMode(mode: PlayerMode) {
    set({ mode });
  },
  setPip(pip: boolean) {
    set({ pip });
  },
  togglePlay() {
    const p = state.player;
    if (!p) return;
    if (p.playing) p.pause();
    else p.play();
  },
  seekTo(seconds: number) {
    const p = state.player;
    if (!p) return;
    const d = p.duration || state.duration;
    p.currentTime = Math.max(0, d > 0 ? Math.min(d - 1, seconds) : seconds);
  },
  seekBy(delta: number) {
    const p = state.player;
    if (p) playback.seekTo(p.currentTime + delta);
  },
  setRate(rate: number) {
    if (state.player) state.player.playbackRate = rate;
    set({ rate });
  },
  setMaxHeight(height: number | null) {
    if (state.player) state.player.maxResolution = height ? { width: Math.round((height * 16) / 9), height } : null;
    set({ maxHeight: height });
  },
  next() {
    const n = state.nav[state.navIndex + 1];
    if (n) playback.goTo(n.number);
  },
  prev() {
    const n = state.nav[state.navIndex - 1];
    if (n) playback.goTo(n.number);
  },
  selectServer: (p: string) => engine?.selectServer(p),
  selectDownloaded: () => engine?.selectDownloaded(),
  retry: () => engine?.retry(),
  setSubtitle: (i: number) => engine?.setSubtitle(i),
  cancelUpNext: () => engine?.cancelUpNext(),
  setQuality: (h: number | null) => engine?.setQuality(h),
};

const resetEpisode: Partial<PlaybackState> = {
  watch: null,
  status: 'idle',
  time: 0,
  duration: 0,
  buffered: 0,
  loadingText: 'Loading…',
  fatal: null,
  failed: [],
  subtitles: [],
  subIndex: -1,
  caption: '',
  upNext: null,
  qualities: [],
  qualitiesLoading: true,
};

// ---------- host: owns the player, mounts one engine per episode ----------

export function PlaybackHost() {
  const player = useVideoPlayer(null, (p) => {
    p.timeUpdateEventInterval = 0.25;
    p.staysActiveInBackground = true; // keeps playing in picture-in-picture / with the screen off
    p.showNowPlayingNotification = true; // media controls in the notification shade & lock screen
    // ExoPlayer's automatic buffer can grow past 100 MB at 1080p; ~30 s ahead is plenty to ride
    // out a slow connection, and downloaded episodes read from disk anyway
    p.bufferOptions = {
      preferredForwardBufferDuration: 30,
      minBufferForPlayback: 2,
      maxBufferBytes: 48 * 1024 * 1024,
    };
  });

  useEffect(() => {
    set({ player });
    return () => set({ player: null });
  }, [player]);

  const session = usePlayback((s) => s.session);
  if (!session) return null;
  return <PlaybackEngine key={`${session.id}:${session.ep}:${session.audio}`} player={player} session={session} />;
}

const UP_NEXT_SECONDS = 8;

function PlaybackEngine({ player, session }: { player: VideoPlayer; session: Session }) {
  // expo-video is driven imperatively (player.currentTime = x), which the React Compiler
  // treats as illegal mutation, so the engine opts out.
  'use no memo';
  const { id, ep, audio, preferred } = session;
  const { settings, update } = useSettings();
  const base = settings.serverUrl;
  const info = useInfo(id);
  const eps = useEpisodes(id);

  const dlId = downloadId(id, ep, audio);
  const download = useDownloads((s) => s.entries[dlId]);
  const isDownloaded = download?.status === 'done';
  const allDownloads = useDownloads((s) => s.settled);

  const row = eps.data?.episodes.find((e) => e.number === ep);
  // Episode list for next/prev and the picker: from the server, or from downloads when offline
  const nav = useMemo(() => {
    if (eps.data) {
      return eps.data.episodes
        .filter((e) => Object.keys(e[audio]).length > 0)
        .map((e) => ({ number: e.number, title: e.title }));
    }
    return Object.values(allDownloads)
      .filter((d) => d.animeId === id && d.audio === audio && d.status === 'done')
      .sort((a, b) => a.episode - b.episode)
      .map((d) => ({ number: d.episode, title: d.episodeTitle }));
  }, [eps.data, allDownloads, id, audio]);
  const navIndex = nav.findIndex((e) => e.number === ep);
  const animeTitle = info.data ? titleOf(info.data.title) : (download?.animeTitle ?? '');
  const cover = info.data?.coverImage.extraLarge || info.data?.coverImage.large || download?.cover || '';
  const episodeTitle = row?.title ?? download?.episodeTitle ?? `Episode ${ep}`;
  const canSwitchAudio = row ? Object.keys(row[audio === 'sub' ? 'dub' : 'sub']).length > 0 : false;

  useEffect(() => {
    set({ nav, navIndex, animeTitle, cover, episodeTitle, isDownloaded, canSwitchAudio });
  }, [nav, navIndex, animeTitle, cover, episodeTitle, isDownloaded, canSwitchAudio]);

  // ---- Qualities across all servers ----
  const probe = useQualities(base, id, row, audio, info.data?.duration ?? null);
  useEffect(() => {
    set({ qualities: probe.data?.options ?? [], qualitiesLoading: probe.isLoading });
  }, [probe.data, probe.isLoading]);

  // Start each episode at the preferred quality
  useEffect(() => {
    playback.setMaxHeight(settings.streamQuality);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Source resolution with automatic server fallback ----
  const candidates = useMemo(() => (row ? candidateProviders(row, audio, preferred) : []), [row, audio, preferred]);
  const failed = useRef(new Set<string>());
  const [watch, setWatch] = useState<WatchData | null>(null);
  const [resolving, setResolving] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const markFailed = (p: string) => {
    failed.current.add(p);
    set({ failed: [...failed.current] });
  };

  const resolve = useCallback(
    async (startWith?: string) => {
      if (!row) return;
      setResolving(true);
      setFatal(null);
      const order = startWith ? [startWith, ...candidates.filter((p) => p !== startWith)] : candidates;
      for (const p of order) {
        if (p !== startWith && failed.current.has(p)) continue;
        try {
          const data = await fetchWatch(base, p, row[audio][p]);
          setWatch(data);
          setResolving(false);
          return;
        } catch {
          markFailed(p);
        }
      }
      setResolving(false);
      setFatal('No server could play this episode right now.');
    },
    [row, audio, candidates, base],
  );

  // Downloaded episodes play from local storage first; on failure fall back to streaming
  const useOffline = isDownloaded && !failed.current.has('downloaded');
  useEffect(() => {
    if (watch || resolving || fatal) return;
    if (useOffline) {
      setResolving(true);
      prepareOfflinePlayback(dlId)
        .then((data) => {
          if (data) setWatch(data);
          else markFailed('downloaded');
        })
        .finally(() => setResolving(false));
    } else if (row) resolve();
    else if (isDownloaded && eps.isError) setFatal('This download could not be played, and the server is unreachable.');
    else if (!isDownloaded && eps.isError) setFatal((eps.error as Error).message);
    else if (!isDownloaded && eps.data && !row) setFatal('Episode not found.');
  }, [row, watch, resolving, fatal, resolve, useOffline, dlId, isDownloaded, eps.isError, eps.data, eps.error]);

  // The decryption key only exists on disk while the episode is open
  useEffect(() => () => releaseOfflinePlayback(dlId), [dlId]);

  // ---- Load the source ----
  const resumeAt = useRef(0);
  // Notification metadata only; kept in a ref so details loading late doesn't reload the stream
  const metadata = useRef({ title: '', artist: '', artwork: '' });
  metadata.current = { title: `Episode ${ep} · ${episodeTitle}`, artist: animeTitle, artwork: cover };

  useEffect(() => {
    if (!watch) return;
    let cancelled = false;
    const saved = getProgress(id, ep);
    // Resume unless the episode was basically finished
    if (!resumeAt.current) {
      resumeAt.current = saved && saved.duration > 0 && saved.position < saved.duration - 30 ? saved.position : 0;
    }
    player
      .replaceAsync({
        uri: watch.streamUrl,
        contentType: watch.isHls ? 'hls' : 'progressive',
        metadata: metadata.current,
      })
      .then(() => {
        if (cancelled) return;
        player.playbackRate = getPlayback().rate;
        player.play();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [watch, player, id, ep]);

  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);

  useEventListener(player, 'sourceLoad', ({ duration: d }) => {
    setDuration(d);
    if (resumeAt.current > 0) {
      player.currentTime = resumeAt.current;
      resumeAt.current = 0;
    }
  });

  // Stream died: silently move on to the next server
  useEventListener(player, 'statusChange', ({ status: s }) => {
    if (s === 'error' && watch) {
      markFailed(watch.provider);
      resumeAt.current = player.currentTime;
      setWatch(null);
    }
  });

  // ---- Progress, skips and up-next ----
  const lastSave = useRef(0);
  const skippedIntro = useRef(false);
  const upNextCancelled = useRef(false);
  const [upNext, setUpNext] = useState<number | null>(null);
  const hasNext = navIndex >= 0 && navIndex < nav.length - 1;

  // Smart downloads: a downloaded episode watched to the end makes room for the next one
  const smartHandled = useRef<string | null>(null);
  const smartDownload = () => {
    if (!settings.smartDownloads || !isDownloaded || smartHandled.current === dlId) return;
    smartHandled.current = dlId;
    const nextNumber = hasNext ? nav[navIndex + 1].number : null;
    const nextRow = nextNumber != null ? eps.data?.episodes.find((e) => e.number === nextNumber) : undefined;
    const queueNext = nextRow && !getDownload(downloadId(id, nextRow.number, audio));
    if (nextRow && queueNext) {
      enqueueDownload({
        animeId: id,
        animeTitle,
        cover,
        episode: nextRow.number,
        episodeTitle: nextRow.title,
        episodeImage: nextRow.image,
        audio,
        quality: download?.quality ?? settings.streamQuality ?? 720,
      });
    }
    removeWatchedLater(dlId);
    showToast(
      queueNext ? `Removing episode ${ep} · downloading episode ${nextRow!.number}` : `Removing watched episode ${ep}`,
      { label: 'Keep', onPress: () => keepWatched(dlId) },
    );
  };

  const save = (position: number, d: number) =>
    saveProgress({ animeId: id, title: animeTitle, cover, episode: ep, audio, provider: watch?.provider, position, duration: d });

  useEventListener(player, 'timeUpdate', ({ currentTime, bufferedPosition }) => {
    setTime(currentTime);
    setBuffered(bufferedPosition);
    const d = player.duration || duration;
    if (watch && d > 0 && Math.abs(currentTime - lastSave.current) >= 5) {
      lastSave.current = currentTime;
      save(currentTime, d);
    }
    if (!watch) return;
    const { intro, outro } = watch;
    if (settings.autoSkip && !skippedIntro.current && intro.end > intro.start && currentTime >= intro.start && currentTime < intro.end - 1) {
      skippedIntro.current = true;
      player.currentTime = intro.end;
    }
    // "Up next" card: from the outro (or the last 20s without skip data) to the end
    const inOutro = outro.end > outro.start && currentTime >= outro.start;
    const nearEnd = d > 60 && d - currentTime <= 20;
    if (settings.autoNext && hasNext && !upNextCancelled.current && (inOutro || nearEnd)) {
      setUpNext((u) => (u === null ? UP_NEXT_SECONDS : u));
    }
  });

  // Count down once per second while the card shows (keeps going in the mini player too)
  useEffect(() => {
    if (upNext === null) return;
    if (upNext <= 0) {
      smartDownload();
      playback.next();
      return;
    }
    if (!isPlaying) return; // paused: hold the countdown
    const t = setTimeout(() => setUpNext((u) => (u === null ? null : u - 1)), 1000);
    return () => clearTimeout(t);
    // smartDownload is rebuilt each render; it only needs to be current when the countdown ends
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upNext, isPlaying]);

  useEventListener(player, 'playToEnd', () => {
    const d = player.duration || duration;
    // A broken stream can "end" at 0:00; treat that as a failed server, not a finished episode
    if (!watch || d < 60 || player.currentTime < d - 15) {
      if (watch) {
        markFailed(watch.provider);
        resumeAt.current = 0;
        setWatch(null);
      }
      return;
    }
    save(d, d);
    smartDownload();
    if (settings.autoNext && hasNext && !upNextCancelled.current) playback.next();
  });

  // ---- Subtitles (rendered by the views; expo-video can't load sidecar files) ----
  const [subIndex, setSubIndex] = useState(-1);
  const [cues, setCues] = useState<Cue[]>([]);

  useEffect(() => {
    if (!watch) return;
    setSubIndex(audio === 'dub' ? -1 : pickDefaultSubtitle(watch.subtitles, settings.subtitleLang));
  }, [watch, audio, settings.subtitleLang]);

  useEffect(() => {
    const sub = watch?.subtitles[subIndex];
    setCues([]);
    if (!sub) return;
    let cancelled = false;
    // Downloaded subtitles are local files; streamed ones come through the server
    (sub.url.startsWith('file://') ? new File(sub.url).text() : fetch(sub.url).then((r) => r.text()))
      .then((t) => !cancelled && setCues(parseSubtitles(t)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [watch, subIndex]);

  const caption = cues.length ? cueAt(cues, time) : '';

  // ---- Publish to the store ----
  const loadingText = fatal
    ? null
    : !watch && !eps.data && !isDownloaded
      ? 'Loading episodes…'
      : resolving || !watch
        ? 'Finding a working server…'
        : status === 'loading'
          ? 'Buffering…'
          : null;

  useEffect(() => {
    set({
      watch,
      status,
      isPlaying,
      time,
      duration,
      buffered,
      loadingText,
      fatal,
      candidates,
      subtitles: watch?.subtitles ?? [],
      subIndex,
      caption,
      upNext,
    });
  }, [watch, status, isPlaying, time, duration, buffered, loadingText, fatal, candidates, subIndex, caption, upNext]);

  // Re-registered every render on purpose so the actions always see current state
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    engine = {
      selectServer(p) {
        if (watch?.provider === p) return;
        resumeAt.current = player.currentTime;
        setWatch(null);
        resolve(p);
      },
      selectDownloaded() {
        if (watch?.provider === 'downloaded') return;
        failed.current.delete('downloaded');
        set({ failed: [...failed.current] });
        resumeAt.current = player.currentTime;
        setWatch(null);
      },
      retry() {
        failed.current.clear();
        set({ failed: [] });
        setFatal(null);
      },
      setSubtitle: setSubIndex,
      cancelUpNext() {
        upNextCancelled.current = true;
        setUpNext(null);
      },
      setQuality(height) {
        update({ streamQuality: height }); // remembered for next time
        playback.setMaxHeight(height);
        if (!height || !probe.data || watch?.provider === 'downloaded') return;
        // Current server lacks this quality: move to one that has it, at the same moment
        const current = watch ? probe.data.byProvider[watch.provider] : undefined;
        if (current?.includes(height)) return;
        const option = probe.data.options.find((o) => o.quality === height);
        const target = option?.providers.find((p) => !failed.current.has(p)) ?? option?.providers[0];
        if (target && target !== watch?.provider) {
          resumeAt.current = player.currentTime;
          setWatch(null);
          resolve(target);
        }
      },
    };
    return () => {
      engine = null;
    };
  });

  return null;
}
