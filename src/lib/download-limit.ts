/** One budget for this phone, including retries and subsequent episodes. */
export class DownloadLimit {
  private active = 0;
  private limit = 2;
  private successes = 0;
  private backoff = 4000;
  private blockedRounds = 0;
  private retryAt = 0;

  get waitSeconds() {
    return Math.max(0, Math.ceil((this.retryAt - Date.now()) / 1000));
  }

  async request<T>(maximum: number, stopped: () => boolean, fetch: () => Promise<T>): Promise<T> {
    while (this.waitSeconds || this.active >= Math.min(maximum, this.limit)) {
      if (stopped()) throw new DownloadStopped();
      await delay(this.waitSeconds ? 400 : 100);
    }
    if (stopped()) throw new DownloadStopped();
    this.active++;
    try {
      const result = await fetch();
      this.blockedRounds = 0;
      if (!this.waitSeconds && ++this.successes >= 20) {
        this.successes = 0;
        this.backoff = 4000;
        this.limit = Math.min(maximum, this.limit + 1);
      }
      return result;
    } finally {
      this.active--;
    }
  }

  slowDown(error: unknown) {
    const now = Date.now();
    const retryAfter = retryAfterMs(error, now);
    if (now < this.retryAt) {
      this.retryAt = Math.max(this.retryAt, now + retryAfter);
      return;
    }
    this.successes = 0;
    this.limit = 1;
    // Spread retries across phones that share the same internet connection.
    this.retryAt = now + Math.max(this.backoff, retryAfter) + Math.random() * 2000;
    this.backoff = Math.min(60_000, this.backoff * 2);
    if (++this.blockedRounds > 7) {
      this.blockedRounds = 0;
      throw new Error('Server still busy. Retry later to continue.');
    }
  }
}

function retryAfterMs(error: unknown, now: number) {
  const details = error as { retryAfter?: string; message?: string };
  const value = details?.retryAfter ?? details?.message?.match(/\(Retry-After: ([^)]+)\)/i)?.[1];
  if (!value) return 0;
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now;
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

export class DownloadStopped extends Error {}

export function delay(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms));
}
