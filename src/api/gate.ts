/**
 * The one door every api.fanbox.cc request goes through.
 *
 * - One request at a time, and at least `interval()` between the end of one and the start of the
 *   next, with ±20 % jitter so the rhythm does not look scripted.
 * - 429 / 503 (and a failed fetch, which is how Fanbox's 429 reaches a page: the error answer has no
 *   CORS headers): honour Retry-After when it can be read, else wait 60 s, 120 s, 240 s… up to 10 min,
 *   and slow every later request down (×2 per hit, up to ×8). The slowdown halves again after
 *   10 good answers in a row.
 * - Other 5xx: shorter waits (10 s, 20 s, 40 s…).
 * - 401 / 403 / 404 / 410: no retry, the caller skips the item.
 * - At most `maxRetries` retries per request, then the error goes to the caller.
 */

export type ApiErrorKind = 'rate' | 'server' | 'forbidden' | 'gone' | 'network' | 'aborted' | 'other';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly kind: ApiErrorKind,
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface WaitInfo {
  ms: number;
  reason: 'interval' | 'rate' | 'server';
  attempt: number;
}

export interface GateOptions {
  /** Base pause between requests, in ms. Read on every request, so a settings change applies at once. */
  interval: () => number;
  maxRetries?: number;
  rateBackoffMs?: number;
  rateBackoffMaxMs?: number;
  serverBackoffMs?: number;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
  /** Called before a wait longer than the normal interval (the UI shows it). */
  onWait?: (info: WaitInfo) => void;
}

export function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ApiError('aborted', 'aborted'));
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ApiError('aborted', 'aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Parses Retry-After (seconds or an HTTP date) into ms. */
export function parseRetryAfter(value: string | null | undefined, now: number): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : undefined;
}

export function classifyStatus(status: number): ApiErrorKind {
  if (status === 429 || status === 503) return 'rate';
  if (status === 401 || status === 403) return 'forbidden';
  if (status === 404 || status === 410) return 'gone';
  if (status >= 500) return 'server';
  return 'other';
}

const RETRYABLE: ReadonlySet<ApiErrorKind> = new Set(['rate', 'server', 'network']);

export class RequestGate {
  private readonly opts: Required<Omit<GateOptions, 'onWait'>> & Pick<GateOptions, 'onWait'>;
  private lock: Promise<void> = Promise.resolve();
  private nextAt = 0;
  private slowdown = 1;
  private goodStreak = 0;

  constructor(options: GateOptions) {
    this.opts = {
      maxRetries: 4,
      rateBackoffMs: 60_000,
      rateBackoffMaxMs: 600_000,
      serverBackoffMs: 10_000,
      now: () => Date.now(),
      sleep: defaultSleep,
      random: Math.random,
      ...options,
    };
  }

  /** Current slowdown factor (1 = normal), for the UI. */
  get factor(): number {
    return this.slowdown;
  }

  private gap(): number {
    const jitter = 0.8 + this.opts.random() * 0.4;
    return Math.max(0, this.opts.interval()) * this.slowdown * jitter;
  }

  private backoff(error: ApiError, attempt: number): number {
    if (error.retryAfterMs !== undefined) return Math.min(error.retryAfterMs, this.opts.rateBackoffMaxMs);
    if (error.kind === 'server') return this.opts.serverBackoffMs * 2 ** attempt;
    return Math.min(this.opts.rateBackoffMs * 2 ** attempt, this.opts.rateBackoffMaxMs);
  }

  /**
   * Runs `task` when it is its turn. `task` should throw an ApiError (see `toApiError`) on failure;
   * anything else counts as a network failure.
   */
  run<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const result = this.lock.then(() => this.attempt(task, signal));
    this.lock = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async attempt<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw new ApiError('aborted', 'aborted');
      const wait = this.nextAt - this.opts.now();
      if (wait > 0) await this.opts.sleep(wait, signal);
      try {
        const value = await task();
        this.nextAt = this.opts.now() + this.gap();
        if (++this.goodStreak >= 10 && this.slowdown > 1) {
          this.slowdown = Math.max(1, this.slowdown / 2);
          this.goodStreak = 0;
        }
        return value;
      } catch (raw) {
        const error = raw instanceof ApiError ? raw : new ApiError(String((raw as Error)?.message ?? raw), 'network');
        this.goodStreak = 0;
        if (error.kind === 'aborted' || signal?.aborted) throw new ApiError('aborted', 'aborted');
        if (!RETRYABLE.has(error.kind) || attempt >= this.opts.maxRetries) {
          this.nextAt = this.opts.now() + this.gap();
          throw error;
        }
        if (error.kind !== 'server') this.slowdown = Math.min(8, this.slowdown * 2);
        const ms = this.backoff(error, attempt);
        this.opts.onWait?.({ ms, reason: error.kind === 'server' ? 'server' : 'rate', attempt: attempt + 1 });
        this.nextAt = this.opts.now() + ms;
      }
    }
  }
}
