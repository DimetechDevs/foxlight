import { NativeModule, requireNativeModule } from 'expo-modules-core';

export interface DownloadSegmentOptions {
  url: string;
  /** file:// URI of the destination */
  dest: string;
  /** Our AES-128 key/IV (hex). Omit both to store the file as-is. */
  keyHex?: string;
  ivHex?: string;
  /** Source stream's own AES-128 key/IV (hex), when the provider encrypts its segments. */
  sourceKeyHex?: string;
  sourceIvHex?: string;
  /** For EXT-X-BYTERANGE playlists */
  rangeStart?: number;
  rangeLength?: number;
  /** Extra request headers, e.g. Referer, when fetching straight from a CDN */
  headers?: Record<string, string>;
  /** Groups segments (one tag per episode) for inflightBytes */
  tag?: string;
}

type Events = {
  /** A button on the download notification was tapped */
  onDownloadAction(event: { action: 'pause' }): void;
  /**
   * Android asked the app to give memory back (ComponentCallbacks2.onTrimMemory).
   * `critical` is set when the system is close to killing apps, or this one is in the background.
   */
  onMemoryPressure(event: { level: number; critical: boolean }): void;
};

declare class KitsuneVaultModule extends NativeModule<Events> {
  offerSeriesTransfer(manifest: string, files: string[], hotspot: boolean): Promise<{
    network?: string; password?: string; pin?: string; code?: string;
  }>;
  receiveSeries(code: string, id: string): Promise<string>;
  seriesTransferProgress(): { bytes: number; total: number; status: string; message: string };
  cancelSeriesTransfer(): void;
  openSeriesWifiSettings(): Promise<void>;
  /** Downloads and (optionally) re-encrypts one segment. Resolves with bytes written. */
  downloadSegment(options: DownloadSegmentOptions): Promise<number>;
  /** Bytes received so far by this tag's segments that are still downloading */
  inflightBytes(tag: string): number;
  /** Shows/updates the ongoing download notification (starts the foreground service). progress -1 = indeterminate */
  updateDownloadNotification(title: string, text: string, progress: number, subText: string | null): void;
  /** Removes it; optionally posts a "finished" notification. */
  stopDownloadNotification(doneTitle: string | null, doneText: string | null): void;
  /** Runs Java garbage collection, so images that are no longer shown release their GPU memory */
  collectGarbage(): Promise<void>;
  /** Media volume, 0–1 */
  getVolume(): number;
  setVolume(level: number): void;
  /** This window's brightness, 0–1 (falls back to the system brightness) */
  getBrightness(): number;
  /** Sets this window's brightness; a negative level hands control back to the system */
  setBrightness(level: number): Promise<void>;
}

export default requireNativeModule<KitsuneVaultModule>('KitsuneVault');

/** Error codes from native: ERR_HTTP_<status> or ERR_VAULT_IO */
export function httpStatusOf(error: unknown): number | null {
  const code = (error as { code?: string })?.code ?? '';
  const m = /^ERR_HTTP_(\d{3})$/.exec(code);
  return m ? Number(m[1]) : null;
}
