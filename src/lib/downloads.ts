import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import { PermissionsAndroid, Platform } from 'react-native';
import { useSyncExternalStore } from 'react';

import Vault, { httpStatusOf } from '../../modules/kitsune-vault';

import { delay, DownloadLimit, DownloadStopped as Stopped } from './download-limit';
import { candidateProviders, EpisodesData, fetchEpisodes, fetchWatch, httpError, WatchData } from './api';
import {
  exactVariant,
  isMasterPlaylist,
  MediaPlaylist,
  parseMaster,
  parseMedia,
  pickAudio,
  pickVariant,
  qualityOf,
  sequenceIv,
} from './hls';
import { AudioPref } from './settings';

// Downloads live in the app's private storage, encrypted with AES-128 (one random key per
// episode, kept in the Android Keystore via SecureStore). The key is written to a cache file
// only while that episode is playing, so the files at rest can't be played outside the app.

export type DownloadStatus = 'queued' | 'downloading' | 'paused' | 'done' | 'error';

export interface DownloadEntry {
  id: string;
  animeId: number;
  animeTitle: string;
  cover: string;
  coverFile?: string;
  episode: number;
  episodeTitle: string;
  /** Episode thumbnail (remote), for the Downloads cards */
  episodeImage?: string;
  audio: AudioPref;
  provider?: string;
  quality?: number;
  status: DownloadStatus;
  error?: string;
  done: number;
  total: number;
  bytes: number;
  createdAt: number;
  completedAt?: number;
  intro?: { start: number; end: number };
  outro?: { start: number; end: number };
  subtitles: { label: string; file: string }[];
  /** File inventory for episodes received from another phone. */
  transferredFiles?: string[];
}

interface Piece {
  file: string; // relative to the episode directory
  url: string;
  encrypt: boolean;
  iv?: string;
  sourceKeyHex?: string;
  sourceIvHex?: string;
  range?: { start: number; length: number };
  /** The same piece straight from its CDN (skipping the server's proxy), when known */
  direct?: { url: string; headers: Record<string, string> };
}

interface Plan {
  provider: string;
  quality: number;
  pieces: Piece[];
  /** Pieces download straight from the CDN; turned off if the CDN refuses */
  direct?: boolean;
}

/**
 * The proxy URL carries the real CDN address and the headers the CDN expects. Downloading
 * from the CDN directly cuts out the server (often the bottleneck) entirely.
 */
function directOf(proxyUrl: string): Piece['direct'] {
  const q = proxyUrl.indexOf('?');
  if (q === -1 || !proxyUrl.slice(0, q).endsWith('/api/proxy')) return undefined;
  const params = new URLSearchParams(proxyUrl.slice(q + 1));
  const url = params.get('url');
  if (!url || params.get('playlist_key')) return undefined;
  const headers: Record<string, string> = {};
  try {
    Object.assign(headers, JSON.parse(params.get('headers') || '{}'));
  } catch {}
  const referer = params.get('referer') || headers.Referer || headers.referer;
  if (referer) {
    headers.Referer = referer;
    const origin = /^(https?:\/\/[^/]+)/i.exec(referer)?.[1];
    if (origin && !headers.Origin) headers.Origin = origin;
  }
  headers['User-Agent'] =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  return { url, headers };
}

/** True when the bytes are real media (MPEG-TS, fragmented MP4, AAC), not a disguised image. */
function looksLikeMedia(b: Uint8Array) {
  if (b.length < 12) return false;
  if (b[0] === 0x47) return true; // MPEG-TS sync byte
  if (b[0] === 0xff && (b[1] & 0xf0) === 0xf0) return true; // ADTS audio
  const box = String.fromCharCode(b[4], b[5], b[6], b[7]);
  return ['ftyp', 'styp', 'moof', 'sidx'].includes(box); // fMP4
}

interface Config {
  serverUrl: string;
  quality: number;
  wifiOnly: boolean;
  connections: number;
}

const STORE_KEY = 'kitsune:downloads';
const MIN_FREE_BYTES = 600 * 1024 * 1024;

let entries: Record<string, DownloadEntry> = {};
let config: Config = { serverUrl: '', quality: 720, wifiOnly: false, connections: 2 };
let blocked: null | 'wifi' | 'offline' = null;
type Run = { stop: 'pause' | 'delete' | null };
/** A single episode owns the phone's connection budget. */
const running = new Map<string, Run>();
const limit = new DownloadLimit();
const listeners = new Set<() => void>();

/** Runtime-only info about the running download (never persisted). */
export interface LiveDownload {
  id: string;
  phase: 'preparing' | 'downloading';
  /** bytes per second over the last few seconds */
  speed: number;
  /** seconds left, when it can be estimated */
  eta: number | null;
  /** 0–1 including pieces still arriving; steadier than finished pieces / total */
  progress?: number;
  retrySeconds?: number;
}
let live: Record<string, LiveDownload> = {};

type Snapshot = {
  entries: Record<string, DownloadEntry>;
  /**
   * The same entries, but replaced only when a download is added, starts, finishes, pauses,
   * fails or is removed, never on progress ticks. Screens that only need to know what is
   * downloaded read this, so a running download doesn't keep redrawing them.
   */
  settled: Record<string, DownloadEntry>;
  blocked: null | 'wifi' | 'offline';
  /** Keyed by download id, one per running episode */
  live: Record<string, LiveDownload>;
};
let settled = entries;
let snapshot: Snapshot = { entries, settled, blocked, live };

// ---------- store ----------

let pendingEmit: ReturnType<typeof setTimeout> | null = null;

function emit(save = true, progressOnly = false) {
  if (pendingEmit) clearTimeout(pendingEmit);
  pendingEmit = null;
  if (!progressOnly) settled = entries;
  snapshot = { entries, settled, blocked, live };
  listeners.forEach((l) => l());
  if (save) persist();
}

function persist() {
  AsyncStorage.setItem(STORE_KEY, JSON.stringify(entries)).catch(() => {});
}

function patch(id: string, p: Partial<DownloadEntry>, persist = true) {
  if (!entries[id]) return;
  entries = { ...entries, [id]: { ...entries[id], ...p } };
  emit(persist);
}

/**
 * Progress ticks: at full speed pieces finish many times a second, and redrawing every
 * screen that shows downloads on each one adds up. Screens catch up at most 4 times a second.
 */
function patchProgress(id: string, p: Partial<DownloadEntry>) {
  if (!entries[id]) return;
  entries = { ...entries, [id]: { ...entries[id], ...p } };
  if (!pendingEmit) pendingEmit = setTimeout(() => emit(false, true), 250);
}

export function useDownloads<T>(select: (s: Snapshot) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => select(snapshot),
  );
}

export const downloadId = (animeId: number, episode: number, audio: AudioPref) => `${animeId}_${episode}_${audio}`;

export function getDownload(id: string): DownloadEntry | undefined {
  return entries[id];
}

// ---------- files & keys ----------

const root = () => new Directory(Paths.document, 'downloads');
const episodeDir = (id: string) => new Directory(Paths.document, 'downloads', id);
const keyFile = (id: string) => new File(Paths.cache, 'vault', `${id}.key`);
const secureKeyName = (id: string) => `kitsune_dl_${id}`;
const importing = new Set<string>();

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));

async function ensureKey(id: string) {
  const existing = await SecureStore.getItemAsync(secureKeyName(id));
  if (existing) return existing;
  const key = toHex(Crypto.getRandomBytes(16));
  await SecureStore.setItemAsync(secureKeyName(id), key);
  return key;
}

function ensureDir(dir: Directory) {
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
}

// ---------- lifecycle ----------

export async function initDownloads() {
  try {
    const raw = await AsyncStorage.getItem(STORE_KEY);
    if (raw) entries = JSON.parse(raw);
  } catch {}
  for (const e of Object.values(entries)) {
    // Interrupted by an app restart: put back in the queue
    if (e.status === 'downloading') entries[e.id] = { ...e, status: 'queued' };
  }
  // Keys only exist on disk during playback; clear any left behind by a crash
  try {
    const vault = new Directory(Paths.cache, 'vault');
    if (vault.exists) vault.delete();
    const transfers = new Directory(Paths.document, 'transfer');
    if (transfers.exists) transfers.delete();
  } catch {}
  emit();

  Network.addNetworkStateListener(() => pump());
  Vault.addListener('onDownloadAction', ({ action }) => {
    if (action === 'pause') pauseAll();
  });
  pump();
  setTimeout(verifyFinished, 3000);
}

/**
 * Repairs downloads marked finished while pieces are missing (older pause bug, deleted files).
 * Runs after launch, one episode at a time with a yield between, so it never holds up the
 * first screen; each episode is one folder listing rather than a disk check per piece.
 */
async function verifyFinished() {
  for (const id of Object.keys(entries)) {
    const e = entries[id];
    if (e?.status !== 'done') continue;
    try {
      const dir = episodeDir(id);
      const plan = readPlan(dir);
      // Piece paths are "v/00001.ts"-style, so list the episode folder and its track folders
      const onDisk = new Set<string>();
      if (dir.exists) {
        for (const item of dir.list()) {
          if (item instanceof Directory) for (const f of item.list()) onDisk.add(`${item.name}/${f.name}`);
          else onDisk.add(item.name);
        }
      }
      const files = e.transferredFiles ?? plan?.pieces.map((p) => p.file);
      const missing = files ? files.filter((file) => !onDisk.has(file)).length : 1;
      // Re-read: the entry may have been deleted or changed while this was waiting its turn
      if (missing && entries[id]?.status === 'done') {
        patch(id, { status: 'paused', done: files ? files.length - missing : 0, total: files?.length ?? 0 });
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 0));
  }
}

export function configureDownloads(next: Config) {
  const changed = next.wifiOnly !== config.wifiOnly || next.serverUrl !== config.serverUrl;
  config = next;
  if (changed) pump();
}

// ---------- public actions ----------

export function enqueueDownload(input: {
  animeId: number;
  animeTitle: string;
  cover: string;
  episode: number;
  episodeTitle: string;
  episodeImage?: string;
  audio: AudioPref;
  provider?: string;
  /** Requested quality (720 = 720p); the server list is searched for exactly this */
  quality: number;
}) {
  const id = downloadId(input.animeId, input.episode, input.audio);
  if (importing.has(id)) return id;
  const existing = entries[id];
  if (existing && existing.status !== 'error') return id;
  entries = {
    ...entries,
    [id]: {
      ...input,
      id,
      status: 'queued',
      done: 0,
      total: 0,
      bytes: 0,
      createdAt: Date.now(),
      subtitles: [],
    },
  };
  emit();
  requestNotificationPermission();
  pump();
  return id;
}

let askedNotificationPermission = false;
/** Android 13+ needs permission to show the progress notification; ask once, on first download. */
function requestNotificationPermission() {
  if (askedNotificationPermission || Platform.OS !== 'android' || Platform.Version < 33) return;
  askedNotificationPermission = true;
  PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => {});
}

/** Backfills the episode thumbnail for downloads saved before thumbnails were stored. */
export function setEpisodeImage(id: string, url: string) {
  if (entries[id] && !entries[id].episodeImage) patch(id, { episodeImage: url });
}

export function pauseDownload(id: string) {
  const run = running.get(id);
  if (run) run.stop = 'pause';
  patch(id, { status: 'paused' });
}

export function resumeDownload(id: string) {
  // Paused a moment ago and still winding down: just cancel the pause
  const run = running.get(id);
  if (run?.stop === 'pause') {
    run.stop = null;
    patch(id, { status: 'downloading', error: undefined });
    return;
  }
  patch(id, { status: 'queued', error: undefined });
  pump();
}

const pendingRemoval = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Smart downloads: removes a watched episode after a grace period, so the person can still
 * keep it (keepWatched) from the notice that announces the removal.
 */
export function removeWatchedLater(id: string, delayMs = 8000) {
  keepWatched(id);
  pendingRemoval.set(
    id,
    setTimeout(() => {
      pendingRemoval.delete(id);
      if (entries[id]?.status === 'done') deleteDownload(id);
    }, delayMs),
  );
}

export function keepWatched(id: string) {
  const t = pendingRemoval.get(id);
  if (t) clearTimeout(t);
  pendingRemoval.delete(id);
}

/** Pauses everything running or waiting in the queue. */
export function pauseAll() {
  const ids = Object.values(entries)
    .filter((e) => e.status === 'downloading' || e.status === 'queued')
    .map((e) => e.id);
  if (!ids.length) return;
  const next = { ...entries };
  for (const id of ids) {
    const run = running.get(id);
    if (run) run.stop = 'pause';
    next[id] = { ...next[id], status: 'paused' };
  }
  entries = next;
  emit();
}

/** Puts every paused download back in the queue, oldest first. */
export function resumeAll() {
  requeue('paused');
}

export function retryFailedDownloads() {
  requeue('error');
}

function requeue(status: 'paused' | 'error') {
  const next = { ...entries };
  let changed = false;
  for (const e of Object.values(entries)) {
    if (e.status !== status) continue;
    const run = running.get(e.id);
    if (run?.stop === 'pause') run.stop = null;
    next[e.id] = { ...e, status: run ? 'downloading' : 'queued', error: undefined };
    changed = true;
  }
  if (!changed) return;
  entries = next;
  emit();
  pump();
}

/** Permanently removes the files and the key. */
export async function deleteDownload(id: string) {
  const run = running.get(id);
  if (run) run.stop = 'delete';
  const { [id]: removed, ...rest } = entries;
  entries = rest;
  emit();
  try {
    const dir = episodeDir(id);
    if (dir.exists) dir.delete();
  } catch {}
  await SecureStore.deleteItemAsync(secureKeyName(id)).catch(() => {});
  if (removed && !Object.values(entries).some((e) => e.animeId === removed.animeId)) {
    try {
      const cover = new File(Paths.document, 'downloads', '_covers', `${removed.animeId}.jpg`);
      if (cover.exists) cover.delete();
    } catch {}
  }
  pump();
}

// ---------- offline playback ----------

/** Writes the episode key where the player can read it; call releaseOfflinePlayback when done. */
export async function prepareOfflinePlayback(id: string): Promise<WatchData | null> {
  const entry = entries[id];
  if (!entry || entry.status !== 'done') return null;
  const master = new File(episodeDir(id), 'master.m3u8');
  if (!master.exists) return null;
  const key = await SecureStore.getItemAsync(secureKeyName(id));
  if (!key) return null;
  const kf = keyFile(id);
  ensureDir(kf.parentDirectory);
  kf.write(fromHex(key));
  return {
    provider: 'downloaded',
    streamUrl: master.uri,
    isHls: true,
    subtitles: entry.subtitles.map((s) => ({
      label: s.label,
      url: new File(episodeDir(id), s.file).uri,
      isDefault: false,
    })),
    intro: entry.intro ?? { start: 0, end: 0 },
    outro: entry.outro ?? { start: 0, end: 0 },
  };
}

export function releaseOfflinePlayback(id: string) {
  try {
    const kf = keyFile(id);
    if (kf.exists) kf.delete();
  } catch {}
}

export function storageUsed() {
  try {
    const dir = root();
    return dir.exists ? (dir.size ?? 0) : 0;
  } catch {
    return 0;
  }
}

// ---------- queue ----------

async function pump() {
  if (!config.serverUrl) return;
  const net = await Network.getNetworkStateAsync().catch(() => null);
  // Picked after the await, so two overlapping pumps can't start the same episode
  const waiting = Object.values(entries)
    .filter((e) => e.status === 'queued' && !running.has(e.id))
    .sort((a, b) => a.createdAt - b.createdAt);

  const offline = net?.isConnected === false;
  const wifiBlocked = config.wifiOnly && net?.type !== Network.NetworkStateType.WIFI;
  const nextBlocked = !waiting.length ? null : offline ? 'offline' : wifiBlocked ? 'wifi' : null;
  if (nextBlocked !== blocked) {
    blocked = nextBlocked;
    emit(false);
  }
  if (blocked || !waiting.length) {
    if (!running.size) finishNotification();
    return;
  }
  if (!running.size) start(waiting[0].id);
}

function start(id: string) {
  const run: Run = { stop: null };
  running.set(id, run);
  setLive(id, { id, phase: 'preparing', speed: 0, eta: null });
  (async () => {
    try {
      await runDownload(id, run);
      if (entries[id]?.status === 'done') completedThisSession.push(entries[id]);
    } catch (e: any) {
      if (entries[id] && !run.stop) patch(id, { status: 'error', error: e?.message || 'Download failed' });
    } finally {
      running.delete(id);
      setLive(id, null);
      pump();
    }
  })();
}

// ---------- live progress & notification ----------

let completedThisSession: DownloadEntry[] = [];
let lastNotified = 0;

function setLive(id: string, next: LiveDownload | null) {
  if (next) live = { ...live, [id]: next };
  else {
    const { [id]: _gone, ...rest } = live;
    live = rest;
  }
  emit(false);
  updateNotification(true);
}

export function formatSpeed(bytesPerSecond: number) {
  if (bytesPerSecond >= 1024 * 1024) return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
  return `${Math.round(bytesPerSecond / 1024)} KB/s`;
}

export function formatEta(seconds: number) {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s left`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min left`;
  return `${Math.floor(seconds / 3600)}h ${Math.round((seconds % 3600) / 60)}m left`;
}

/** At most once a second, except for phase changes. One notification covers every running episode. */
function updateNotification(force = false) {
  const items = Object.values(live)
    .map((l) => ({ l, e: entries[l.id] }))
    .filter((x) => x.e);
  if (!items.length) return;
  const now = Date.now();
  if (!force && now - lastNotified < 1000) return;
  lastNotified = now;
  const queued = Object.values(entries).filter((x) => x.status === 'queued' && !live[x.id]).length;
  const done = items.reduce((n, x) => n + (x.l.progress != null ? x.l.progress * x.e.total : x.e.done), 0);
  const total = items.reduce((n, x) => n + x.e.total, 0);
  const pct = total > 0 ? Math.floor((done / total) * 100) : 0;
  const speed = items.reduce((n, x) => n + x.l.speed, 0);
  const etas = items.map((x) => x.l.eta).filter((t): t is number => t != null);
  const preparing = items.every((x) => x.l.phase === 'preparing');
  const retrySeconds = items[0].l.retrySeconds;
  const first = items[0].e;
  const title = items.length === 1 ? `${first.animeTitle} · Episode ${first.episode}` : `Downloading ${items.length} episodes`;
  const text = retrySeconds
    ? `Server busy · retrying in ${retrySeconds}s`
    : preparing
      ? 'Preparing…'
      : [`${pct}%`, speed > 0 ? formatSpeed(speed) : null, etas.length ? formatEta(Math.max(...etas)) : null]
        .filter(Boolean)
        .join(' · ');
  try {
    Vault.updateDownloadNotification(title, text, preparing ? -1 : pct, queued ? `${queued} more queued` : null);
  } catch {}
}

function finishNotification() {
  const done = completedThisSession;
  completedThisSession = [];
  try {
    if (done.length === 1) Vault.stopDownloadNotification('Download complete', `${done[0].animeTitle} · Episode ${done[0].episode}`);
    else if (done.length > 1) Vault.stopDownloadNotification('Downloads complete', `${done.length} episodes ready to watch offline`);
    else Vault.stopDownloadNotification(null, null);
  } catch {}
}

async function preparePlan(id: string, dir: Directory, run: Run, previous?: Plan) {
  const update = () => {
    const retrySeconds = limit.waitSeconds;
    if (live[id]?.retrySeconds !== retrySeconds) {
      setLive(id, { id, phase: 'preparing', speed: 0, eta: null, retrySeconds });
    }
  };
  update();
  const timer = setInterval(update, 1000);
  try {
    return await withRetry(() => !!run.stop, () => buildPlan(id, dir, previous?.provider, previous?.quality), true);
  } finally {
    clearInterval(timer);
  }
}

async function runDownload(id: string, run: { stop: 'pause' | 'delete' | null }) {
  if (Paths.availableDiskSpace < MIN_FREE_BYTES) throw new Error('Not enough free storage');
  patch(id, { status: 'downloading', error: undefined });

  const dir = episodeDir(id);
  if (entries[id]?.transferredFiles) {
    if (dir.exists) dir.delete();
    patch(id, { transferredFiles: undefined, done: 0, total: 0, bytes: 0 });
  }
  ensureDir(dir);
  const key = await ensureKey(id);

  let plan = readPlan(dir);
  if (!plan) {
    plan = await preparePlan(id, dir, run);
    if (run.stop) throw new Stopped();
    writePlan(dir, plan);
  }
  patch(id, { total: plan.pieces.length, provider: plan.provider, quality: plan.quality });

  let refreshed = false;
  for (;;) {
    try {
      await fetchPieces(id, dir, plan, key, run);
      break;
    } catch (e) {
      const status = httpStatusOf(e);
      // Stream links expire; ask the server for fresh ones once, then continue where we left off
      if (!refreshed && status && [401, 403, 404, 410].includes(status)) {
        refreshed = true;
        const t0 = Date.now();
        console.warn(`[download] ${id}: HTTP ${status}, asking the server for fresh links`);
        const fresh = await preparePlan(id, dir, run, plan);
        if (run.stop) throw new Stopped();
        if (fresh.pieces.length !== plan.pieces.length || fresh.provider !== plan.provider || fresh.quality !== plan.quality) {
          wipePieces(dir); // different encode: start this episode over
          patch(id, { bytes: 0, done: 0 });
        }
        console.warn(`[download] ${id}: fresh links after ${Date.now() - t0}ms`);
        plan = fresh;
        writePlan(dir, plan);
        patch(id, { total: plan.pieces.length, quality: plan.quality, provider: plan.provider });
        continue;
      }
      throw e;
    }
  }

  if (run.stop) throw new Stopped();
  // Never call a download finished unless every piece is really on disk
  const missing = missingPieces(dir, plan);
  if (missing) throw new Error(`${missing} pieces failed to download`);

  patch(id, {
    status: 'done',
    completedAt: Date.now(),
    done: plan.pieces.length,
    bytes: dir.size ?? entries[id]?.bytes ?? 0,
  });
}

async function fetchPieces(
  id: string,
  dir: Directory,
  plan: Plan,
  key: string,
  run: { stop: 'pause' | 'delete' | null },
) {
  let done = plan.pieces.filter((p) => new File(dir, p.file).exists).length;
  let bytes = entries[id]?.bytes ?? 0;
  patch(id, { done });

  const queue = plan.pieces.filter((p) => !new File(dir, p.file).exists);
  let failure: unknown = null;
  // Rolling window of (time, bytes) for the speed readout
  const samples: { t: number; bytes: number }[] = [{ t: Date.now(), bytes }];
  setLive(id, { id, phase: 'downloading', speed: 0, eta: null });
  const workers = Math.max(1, Math.min(12, config.connections));

  // Speed, time left and progress count bytes of pieces still arriving too: large pieces take
  // several seconds each, and counting only finished ones made progress stop, then jump
  const refresh = () => {
    let partial = 0;
    try {
      partial = Vault.inflightBytes(id);
    } catch {}
    const now = Date.now();
    const seen = bytes + partial;
    samples.push({ t: now, bytes: seen });
    while (samples.length > 2 && now - samples[0].t > 8000) samples.shift();
    const first = samples[0];
    const speed = now > first.t ? Math.max(0, ((seen - first.bytes) * 1000) / (now - first.t)) : 0;
    const avgPiece = done > 0 ? bytes / done : 0;
    const arriving = avgPiece > 0 ? Math.min(partial / avgPiece, workers) : 0;
    const progress = Math.min(0.999, (done + arriving) / plan.pieces.length);
    const left = Math.max(0, plan.pieces.length * avgPiece - seen);
    const eta = speed > 0 && avgPiece > 0 ? left / speed : null;
    const retrySeconds = limit.waitSeconds;
    live = { ...live, [id]: { id, phase: 'downloading', speed, eta: retrySeconds ? null : eta, progress, retrySeconds } };
    if (!pendingEmit) pendingEmit = setTimeout(() => emit(false, true), 250);
    updateNotification();
  };
  const ticker = setInterval(refresh, 1000);

  // Workers never throw: they drain until done, stopped or failed, so that when this function
  // returns no native download is still writing in the background
  const worker = async () => {
    while (queue.length && !failure && !run.stop) {
      const piece = queue.shift()!;
      const dest = new File(dir, piece.file);
      ensureDir(dest.parentDirectory);
      try {
        // Await first, then add: `bytes += await …` reads `bytes` before the await,
        // so parallel workers would overwrite each other's totals
        const fetchPiece = (useDirect: boolean) =>
          withRetry(() => !!run.stop || !!failure, () =>
            Vault.downloadSegment({
              url: useDirect ? piece.direct!.url : piece.url,
              headers: useDirect ? piece.direct!.headers : undefined,
              dest: dest.uri,
              keyHex: piece.encrypt ? key : undefined,
              ivHex: piece.encrypt ? piece.iv : undefined,
              sourceKeyHex: piece.sourceKeyHex,
              sourceIvHex: piece.sourceIvHex,
              rangeStart: piece.range?.start,
              rangeLength: piece.range?.length,
              tag: id,
            }),
          );
        let written: number;
        const started = Date.now();
        if (plan.direct && piece.direct) {
          try {
            written = await fetchPiece(true);
          } catch (e) {
            // A 429 means "slow down", not "you're blocked": the proxy would get the same answer
            const refused = httpStatusOf(e);
            if (refused === null || refused === 429 || refused === 503) throw e;
            // The CDN refused us (e.g. signed links tied to the server's IP): proxy from now on
            console.warn(`[download] ${id}: CDN refused (${httpStatusOf(e)}), switching to the proxy`);
            plan.direct = false;
            writePlan(dir, plan);
            written = await fetchPiece(false);
          }
        } else {
          written = await fetchPiece(false);
        }
        bytes += written;
        done++;
        if (Date.now() - started > 20000) console.warn(`[download] ${id}: ${piece.file} took ${Date.now() - started}ms`);
        // Progress is cheap to show but not worth persisting on every segment
        patchProgress(id, { done, bytes });
        if (done % 10 === 0) persist();
        refresh();
        // Safety rail: stop before the phone runs out of space mid-episode (it resumes later)
        if (done % 20 === 0 && Paths.availableDiskSpace < MIN_FREE_BYTES) {
          failure = new Error('Storage almost full. Free up space, then resume.');
        }
      } catch (e) {
        failure ??= e;
      }
    }
  };

  // Read per run, so a changed setting applies from the next episode (or resume)
  try {
    await Promise.all(Array.from({ length: workers }, worker));
  } finally {
    clearInterval(ticker);
  }
  patch(id, { done, bytes });
  if (run.stop) throw new Stopped();
  if (failure) throw failure;
}

function missingPieces(dir: Directory, plan: Plan) {
  return plan.pieces.filter((p) => !new File(dir, p.file).exists).length;
}

async function withRetry<T>(stopped: () => boolean, fn: () => Promise<T>, preparing = false): Promise<T> {
  const delays = [2000, 5000, 10000];
  let attempt = 0;
  for (;;) {
    try {
      const maximum = Math.max(1, Math.min(12, config.connections));
      return await limit.request(maximum, stopped, fn);
    } catch (error) {
      if (error instanceof Stopped || stopped()) throw new Stopped();
      const status = httpStatusOf(error);
      if (status === 429 || status === 503) {
        limit.slowDown(error);
        continue;
      }
      if (status !== null && status < 500) throw error;
      // Unsupported formats, missing episodes and local storage failures need user action.
      if (preparing && status === null && !(error instanceof TypeError)) throw error;
      if (attempt >= delays.length) throw error;
      const until = Date.now() + delays[attempt++] + Math.random() * 500;
      while (Date.now() < until) {
        if (stopped()) throw new Stopped();
        await delay(Math.min(400, until - Date.now()));
      }
    }
  }
}

// ---------- planning ----------

function readPlan(dir: Directory): Plan | null {
  try {
    const f = new File(dir, 'plan.json');
    return f.exists ? JSON.parse(f.textSync()) : null;
  } catch {
    return null;
  }
}

function writePlan(dir: Directory, plan: Plan) {
  new File(dir, 'plan.json').write(JSON.stringify(plan));
}

function wipePieces(dir: Directory) {
  for (const sub of ['v', 'a']) {
    try {
      const d = new Directory(dir, sub);
      if (d.exists) d.delete();
    } catch {}
  }
}

async function fetchText(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw httpError(res);
  return res.text();
}

/** Downloads a small file (e.g. a source key) via native code and returns its bytes as hex. */
async function fetchHex(url: string, dir: Directory) {
  const tmp = new File(dir, `tmp-${Date.now()}.bin`);
  await Vault.downloadSegment({ url, dest: tmp.uri });
  const hex = toHex(await tmp.bytes());
  tmp.delete();
  return hex;
}

// Keep late provider responses available for the rest of a batch.
let listing: { base: string; animeId: number; expires: number; data: EpisodesData } | undefined;

async function downloadRow(base: string, entry: DownloadEntry) {
  const { animeId, episode, audio } = entry;
  if (listing?.base === base && listing.animeId === animeId && listing.expires > Date.now()) {
    const row = listing.data.episodes.find(e => e.number === episode);
    if (row && Object.keys(row[audio]).length) return row;
  }
  const item: NonNullable<typeof listing> = { base, animeId, expires: Date.now() + 600_000, data: { episodes: [], providers: [] } };
  item.data = await fetchEpisodes(base, animeId, data => { item.data = data; });
  listing = item;
  return item.data.episodes.find(e => e.number === episode);
}

async function buildPlan(id: string, dir: Directory, preferred?: string, fixedQuality?: number): Promise<Plan> {
  const entry = entries[id];
  if (!entry) throw new Stopped();
  const base = config.serverUrl;

  const row = await downloadRow(base, entry);
  if (!row) throw new Error('Episode is no longer listed');
  const providers = candidateProviders(row, entry.audio, preferred ?? entry.provider);
  if (!providers.length) throw new Error(`No ${entry.audio} source for this episode`);

  const streams = new Map<string, WatchData>();
  const quality = fixedQuality ?? entry.quality ?? config.quality;
  let lastError: unknown = new Error('No downloadable server found');
  // First every server for exactly the chosen quality, then the nearest lower one as a fallback.
  // MP4-only servers are skipped: an encrypted MP4 can't be decrypted by the player on the fly.
  for (const exact of [true, false]) {
    for (const provider of providers) {
      try {
        if (running.get(id)?.stop || !entries[id]) throw new Stopped();
        const watch = streams.get(provider) ?? await fetchWatch(base, provider, row[entry.audio][provider]);
        streams.set(provider, watch);
        if (!watch.isHls) throw new Error('Not an HLS stream');
        const plan = await planFromWatch(id, dir, watch, quality, exact);
        await saveExtras(id, dir, watch);
        return plan;
      } catch (e) {
        const status = httpStatusOf(e);
        if (e instanceof Stopped || status === 429 || status === 503) throw e;
        lastError = e;
      }
    }
  }
  throw lastError;
}

async function planFromWatch(
  id: string,
  dir: Directory,
  watch: WatchData,
  targetHeight: number,
  exact: boolean,
): Promise<Plan> {
  const keyUri = keyFile(id).uri;
  const masterText = await fetchText(watch.streamUrl);

  let videoUrl = watch.streamUrl;
  let videoText = masterText;
  let audioUrl: string | undefined;
  let quality = 0;
  let codecs: string | undefined;
  let bandwidth = 0;

  if (isMasterPlaylist(masterText)) {
    const { variants, audio } = parseMaster(masterText, watch.streamUrl);
    const variant = exact ? exactVariant(variants, targetHeight) : pickVariant(variants, targetHeight);
    if (!variant) throw new Error(`No ${targetHeight}p on this server`);
    quality = variant.height ? qualityOf(variant.height) : 0;
    codecs = variant.codecs;
    bandwidth = variant.bandwidth;
    videoUrl = variant.uri;
    videoText = await fetchText(videoUrl);
    const wanted = entries[id].audio;
    const audioTrack = variant.audioGroup ? pickAudio(audio, variant.audioGroup, wanted) : undefined;
    // Some servers label a Japanese-only stream as "dub"; don't save that as a dub
    if (wanted === 'dub' && audioTrack && /^(ja|jp|jpn)/.test(audioTrack.language)) {
      throw new Error('This server has no English audio');
    }
    audioUrl = audioTrack?.uri;
  } else if (exact) {
    throw new Error('This server does not say which quality it is');
  }

  const video = parseMedia(videoText, videoUrl);
  const audio = audioUrl ? parseMedia(await fetchText(audioUrl), audioUrl) : undefined;
  if (!video.segments.length) throw new Error('Empty playlist');

  const sourceKeys = new Map<string, string>();
  const pieces: Piece[] = [];
  const addTrack = async (track: MediaPlaylist, prefix: 'v' | 'a') => {
    const ext = track.map ? 'm4s' : 'ts';
    if (track.map) {
      const mk = track.map.key;
      pieces.push({
        file: `${prefix}/init.mp4`,
        url: track.map.uri,
        encrypt: false, // codec setup only, no media; kept outside the key so the player can read it
        sourceKeyHex: mk ? await sourceKey(mk.uri) : undefined,
        sourceIvHex: mk ? (mk.iv ?? sequenceIv(0)) : undefined,
        range: track.map.byteRange,
      });
    }
    track.segments.forEach((seg, i) => {
      pieces.push({
        file: `${prefix}/${String(i).padStart(5, '0')}.${ext}`,
        url: seg.uri,
        direct: directOf(seg.uri),
        encrypt: true,
        iv: sequenceIv(i),
        sourceKeyHex: seg.key ? `@${seg.key.uri}` : undefined, // resolved below
        sourceIvHex: seg.key ? (seg.key.iv ?? sequenceIv(seg.sequence)) : undefined,
        range: seg.byteRange,
      });
    });
    new File(dir, prefix === 'v' ? 'video.m3u8' : 'audio.m3u8').write(localPlaylist(track, prefix, keyUri));
  };

  const sourceKey = async (uri: string) => {
    if (!sourceKeys.has(uri)) sourceKeys.set(uri, await fetchHex(uri, dir));
    return sourceKeys.get(uri)!;
  };

  await addTrack(video, 'v');
  if (audio) await addTrack(audio, 'a');
  for (const p of pieces) {
    if (p.sourceKeyHex?.startsWith('@')) p.sourceKeyHex = await sourceKey(p.sourceKeyHex.slice(1));
  }

  // Local master playlist ties the (optional) separate audio track to the video
  const lines = ['#EXTM3U', '#EXT-X-VERSION:6'];
  if (audio) {
    lines.push('#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Audio",DEFAULT=YES,AUTOSELECT=YES,URI="audio.m3u8"');
  }
  const attrs = [`BANDWIDTH=${bandwidth || 1_000_000}`];
  if (codecs) attrs.push(`CODECS="${codecs}"`);
  if (audio) attrs.push('AUDIO="aud"');
  lines.push(`#EXT-X-STREAM-INF:${attrs.join(',')}`, 'video.m3u8');
  new File(dir, 'master.m3u8').write(lines.join('\n') + '\n');

  const sample = pieces.find((p) => p.encrypt) ?? pieces[0];
  const probe = new File(dir, `probe-${Date.now()}.bin`);

  // Try one piece straight from the CDN: if it arrives as real media, download every piece
  // that way. Disguised pieces (image wrappers) or encrypted ones keep going through the proxy.
  let direct = false;
  if (sample.direct && !sample.sourceKeyHex) {
    try {
      await Vault.downloadSegment({
        url: sample.direct.url,
        headers: sample.direct.headers,
        dest: probe.uri,
        rangeStart: sample.range?.start,
        rangeLength: sample.range?.length,
      });
      direct = looksLikeMedia(await probe.bytes());
    } catch (error) {
      const status = httpStatusOf(error);
      if (status === 429 || status === 503) throw error;
      direct = false;
    } finally {
      if (probe.exists) probe.delete();
    }
  }

  // A playlist can load while its video pieces are unreachable; check one before committing
  // to this server, so a broken one fails over to the next instead of failing the download
  if (!direct) {
    try {
      await Vault.downloadSegment({
        url: sample.url,
        dest: probe.uri,
        rangeStart: sample.range?.start,
        rangeLength: sample.range?.length,
      });
    } finally {
      if (probe.exists) probe.delete();
    }
  }

  return { provider: watch.provider, quality, pieces, direct };
}

function localPlaylist(track: MediaPlaylist, prefix: string, keyUri: string) {
  const ext = track.map ? 'm4s' : 'ts';
  const out = [
    '#EXTM3U',
    '#EXT-X-VERSION:6',
    `#EXT-X-TARGETDURATION:${Math.ceil(track.targetDuration)}`,
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-PLAYLIST-TYPE:VOD',
  ];
  // Init section first and unencrypted; everything after the KEY tag is AES-128 with our key
  if (track.map) out.push(`#EXT-X-MAP:URI="${prefix}/init.mp4"`);
  out.push(`#EXT-X-KEY:METHOD=AES-128,URI="${keyUri}"`);
  track.segments.forEach((seg, i) => {
    if (seg.discontinuity) out.push('#EXT-X-DISCONTINUITY');
    out.push(`#EXTINF:${seg.duration.toFixed(3)},`, `${prefix}/${String(i).padStart(5, '0')}.${ext}`);
  });
  out.push('#EXT-X-ENDLIST');
  return out.join('\n') + '\n';
}

/** Subtitles, skip times and the cover, so the episode is fully usable offline. */
async function saveExtras(id: string, dir: Directory, watch: WatchData) {
  const subsDir = new Directory(dir, 'subs');
  ensureDir(subsDir);
  const subtitles: DownloadEntry['subtitles'] = [];
  for (const [i, sub] of watch.subtitles.entries()) {
    try {
      const text = await fetchText(sub.url);
      const file = `subs/${i}.txt`;
      new File(dir, file).write(text);
      subtitles.push({ label: sub.label, file });
    } catch {}
  }

  const entry = entries[id];
  let coverFile = entry?.coverFile;
  if (entry && !coverFile && entry.cover) {
    try {
      const covers = new Directory(Paths.document, 'downloads', '_covers');
      ensureDir(covers);
      const f = new File(covers, `${entry.animeId}.jpg`);
      if (!f.exists) await File.downloadFileAsync(entry.cover, f);
      coverFile = f.uri;
    } catch {}
  }
  patch(id, { subtitles, intro: watch.intro, outro: watch.outro, coverFile });
}

const TRANSFER_MEDIA = /^(?:master\.m3u8|video\.m3u8|audio\.m3u8|[av]\/(?:init\.mp4|\d+\.(?:ts|m4s))|subs\/\d+\.txt)$/;

interface TransferEpisode {
  entry: DownloadEntry;
  key: string;
  files: string[];
}

function checkTransfer(signal: AbortSignal) {
  if (signal.aborted) throw new Error('Transfer cancelled.');
}

export async function offerDownloadedSeries(animeId: number, signal: AbortSignal, hotspot: boolean) {
  const completed = Object.values(entries).filter((e) => e.animeId === animeId && e.status === 'done');
  if (!completed.length) throw new Error('No completed episodes to send.');
  const episodes: TransferEpisode[] = [];
  for (const entry of completed) {
    checkTransfer(signal);
    const dir = episodeDir(entry.id);
    const key = await SecureStore.getItemAsync(secureKeyName(entry.id));
    const pieces = entry.transferredFiles ?? readPlan(dir)?.pieces.map((p) => p.file);
    if (!key || !pieces) throw new Error(`Episode ${entry.episode} is missing download data.`);
    const files = [...new Set([
      'master.m3u8',
      'video.m3u8',
      ...(new File(dir, 'audio.m3u8').exists ? ['audio.m3u8'] : []),
      ...pieces,
      ...entry.subtitles.map((sub) => sub.file),
    ])];
    if (files.some((file) => !TRANSFER_MEDIA.test(file) || !new File(dir, file).exists))
      throw new Error(`Episode ${entry.episode} is incomplete.`);
    episodes.push({ entry: { ...entry, coverFile: undefined, transferredFiles: undefined }, key, files });
  }
  checkTransfer(signal);
  return Vault.offerSeriesTransfer(JSON.stringify(episodes), episodes.flatMap(({ entry, files }) => files.map((file) => `${entry.id}/${file}`)), hotspot);
}

function validatePlaylist(file: File, files: Set<string>, keyUri: string) {
  if ((file.size ?? 0) > 8 * 1024 * 1024) throw new Error('Invalid episode playlist.');
  const lines = file.textSync().trim().split(/\r?\n/);
  if (lines[0] !== '#EXTM3U') throw new Error('Invalid episode playlist.');
  const master = file.name === 'master.m3u8';
  const track = file.name === 'audio.m3u8' ? 'a' : 'v';
  const expected = master ? /^(video|audio)\.m3u8$/ : new RegExp(`^${track}/\\d+\\.(ts|m4s)$`);
  let keyCount = 0;
  let segmentCount = 0;
  const rewritten = lines.map((line) => {
    if (expected.test(line) && files.has(line)) {
      segmentCount++;
      return line;
    }
    if (line === '#EXTM3U' || /^#EXT-X-VERSION:\d+$/.test(line)) return line;
    if (master) {
      if (/^#EXT-X-STREAM-INF:BANDWIDTH=\d+(?:,CODECS="[a-z0-9., -]+")?(?:,AUDIO="aud")?$/i.test(line)) return line;
      if (line === '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Audio",DEFAULT=YES,AUTOSELECT=YES,URI="audio.m3u8"' && files.has('audio.m3u8')) return line;
    } else {
      if (/^#(?:EXT-X-(?:TARGETDURATION:\d+|MEDIA-SEQUENCE:\d+|PLAYLIST-TYPE:VOD|DISCONTINUITY|ENDLIST)|EXTINF:\d+(?:\.\d+)?,)$/.test(line)) return line;
      if (line === `#EXT-X-MAP:URI="${track}/init.mp4"` && files.has(`${track}/init.mp4`)) return line;
      if (/^#EXT-X-KEY:METHOD=AES-128,URI="[^"]+"$/.test(line) && keyCount++ === 0)
        return `#EXT-X-KEY:METHOD=AES-128,URI="${keyUri}"`;
    }
    throw new Error('The series contains an unsupported playlist.');
  });
  if (!segmentCount || (!master && keyCount !== 1)) throw new Error('The series contains an incomplete playlist.');
  file.write(rewritten.join('\n') + '\n');
}

export async function receiveDownloadedSeries(code: string, signal: AbortSignal) {
  const transferId = Crypto.randomUUID();
  const staging = new Directory(Paths.document, 'transfer', transferId);
  const reserved: string[] = [];
  const imported: DownloadEntry[] = [];
  const moved: string[] = [];
  const savedKeys: string[] = [];
  try {
    const raw: unknown = JSON.parse(await Vault.receiveSeries(code.trim(), transferId));
    checkTransfer(signal);
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 5_000) throw new Error('Invalid series data.');
    const episodes = raw as TransferEpisode[];
    const ids = new Set<string>();
    const animeId = episodes[0]?.entry?.animeId;
    const pending: TransferEpisode[] = [];
    for (const { entry, key, files } of episodes) {
      if (!entry || !Number.isSafeInteger(entry.animeId) || entry.animeId < 1 || entry.animeId !== animeId ||
          !Number.isFinite(entry.episode) || entry.episode <= 0 || !['sub', 'dub'].includes(entry.audio) ||
          entry.id !== downloadId(entry.animeId, entry.episode, entry.audio) || ids.has(entry.id) ||
          typeof entry.animeTitle !== 'string' || typeof entry.episodeTitle !== 'string' ||
          typeof key !== 'string' || !/^[a-f0-9]{32}$/i.test(key) || !Array.isArray(files) ||
          files.some((file) => typeof file !== 'string' || !TRANSFER_MEDIA.test(file)) ||
          !Array.isArray(entry.subtitles) || entry.subtitles.some((sub) =>
            !sub || typeof sub.label !== 'string' || !/^subs\/\d+\.txt$/.test(sub.file) || !files.includes(sub.file))) {
        throw new Error('Invalid episode metadata.');
      }
      ids.add(entry.id);
      if (entries[entry.id] || importing.has(entry.id) || running.has(entry.id)) continue;
      const folder = new Directory(staging, entry.id);
      const paths = new Set(files);
      if (!paths.has('master.m3u8') || !paths.has('video.m3u8') ||
          files.some((file) => !new File(folder, file).exists)) throw new Error('The transfer is missing episode files.');
      for (const playlist of ['master.m3u8', 'video.m3u8', 'audio.m3u8']) {
        if (paths.has(playlist)) validatePlaylist(new File(folder, playlist), paths, keyFile(entry.id).uri);
      }
      pending.push({ entry, key, files });
    }

    ensureDir(root());
    for (const { entry, key, files } of pending) {
      checkTransfer(signal);
      const id = entry.id;
      importing.add(id);
      reserved.push(id);
      const source = new Directory(staging, id);
      const target = episodeDir(id);
      if (target.exists) throw new Error('An unfinished copy already occupies this download.');
      await source.move(target);
      moved.push(id);
      await SecureStore.setItemAsync(secureKeyName(id), key);
      savedKeys.push(id);
      imported.push({
        id, animeId: entry.animeId, animeTitle: entry.animeTitle, episode: entry.episode,
        episodeTitle: entry.episodeTitle, audio: entry.audio, cover: imageUrl(entry.cover) ?? '',
        episodeImage: imageUrl(entry.episodeImage), quality: Number.isFinite(entry.quality) ? entry.quality : undefined,
        status: 'done', done: files.length, total: files.length, bytes: target.size ?? 0,
        createdAt: Date.now(), completedAt: Date.now(), subtitles: entry.subtitles,
        intro: safeTiming(entry.intro), outro: safeTiming(entry.outro), transferredFiles: files,
      });
    }
    checkTransfer(signal);
    entries = { ...entries, ...Object.fromEntries(imported.map((entry) => [entry.id, entry])) };
    emit();
    return { imported: imported.length, skipped: episodes.length - imported.length };
  } catch (error) {
    for (const id of moved) {
      try { episodeDir(id).delete(); } catch {}
    }
    await Promise.all(savedKeys.map((id) => SecureStore.deleteItemAsync(secureKeyName(id)).catch(() => {})));
    throw error;
  } finally {
    for (const id of reserved) importing.delete(id);
    try { if (staging.exists) staging.delete(); } catch {}
  }
}

function imageUrl(value: string | undefined) {
  return typeof value === 'string' && /^https?:\/\//i.test(value) ? value : undefined;
}

function safeTiming(value: DownloadEntry['intro']) {
  return value && Number.isFinite(value.start) && Number.isFinite(value.end) && value.start >= 0 && value.end >= value.start
    ? { start: value.start, end: value.end }
    : undefined;
}
