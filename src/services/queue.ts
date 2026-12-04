import { zipSync, strToU8 } from 'fflate';
import { getPlatform, type ConflictAction, type DownloadResult } from '../platform';
import { Emitter, sleep } from '../utils/emitter';

/**
 * Download queue for downloads.fanbox.cc / pixiv.pximg.net (CDN, not the API): a few files at a
 * time (at most 3), a pause between starts, up to 3 attempts per file, the thumbnail as a second
 * chance for an original image the server refuses. Items arrive while crawling continues.
 */

export interface ZipMember {
  path: string;
  url?: string;
  text?: string;
}

export interface DownloadItem {
  id: string;
  postId: string;
  filename: string;
  url?: string;
  retryUrl?: string;
  /** History key; absent for generated files. */
  key?: string;
  /** Generated text file (kept as text so an interrupted job can be resumed). */
  text?: { content: string; mime: string };
  /** One ZIP per post where the platform cannot make folders. */
  zip?: ZipMember[];
  size?: number;
}

export type ItemOutcome = 'done' | 'skipped' | 'failed' | 'canceled';

export interface QueueEvents extends Record<string, unknown> {
  start: DownloadItem;
  finish: { item: DownloadItem; outcome: ItemOutcome; bytes?: number; error?: string };
  idle: void;
}

export interface QueueOptions {
  concurrency: () => number;
  /** Pause between the start of two downloads, ms. */
  interval: () => number;
  conflict: () => ConflictAction;
  /** Return true to skip (already downloaded). */
  skip?: (item: DownloadItem) => boolean;
  /** Return a reason to hold the queue before the next file (the daily limit). */
  gate?: () => string | null;
  maxAttempts?: number;
}

export const MAX_CONCURRENCY = 3;

async function makeZip(members: ZipMember[], signal: AbortSignal): Promise<Blob> {
  const platform = getPlatform();
  const files: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const member of members) {
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    const data = member.text !== undefined ? strToU8(member.text) : new Uint8Array(await (await platform.fetchBlob(member.url!, signal)).arrayBuffer());
    let path = member.path;
    for (let n = 2; files[path]; n++) path = member.path.replace(/(\.[^./]+)?$/, ` (${n})$1`);
    // Images and archives are already compressed: store them
    files[path] = [data, { level: 0 }];
  }
  return new Blob([zipSync(files) as BlobPart], { type: 'application/zip' });
}

export class DownloadQueue extends Emitter<QueueEvents> {
  private readonly items: DownloadItem[] = [];
  private active = 0;
  private running = false;
  private nextStart = 0;
  private controller = new AbortController();
  private held: string | null = null;

  constructor(private readonly opts: QueueOptions) {
    super();
  }

  get pending(): number {
    return this.items.length;
  }

  get busy(): number {
    return this.active;
  }

  /** Why the queue is waiting (daily limit), or null. */
  get holdReason(): string | null {
    return this.held;
  }

  remaining(): DownloadItem[] {
    return [...this.items];
  }

  add(items: DownloadItem[]): void {
    this.items.push(...items);
    this.pump();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.held = null;
    if (this.controller.signal.aborted) this.controller = new AbortController();
    this.pump();
  }

  pause(): void {
    this.running = false;
  }

  /** Drops what is waiting and cancels what is running. */
  stop(): void {
    this.running = false;
    this.items.length = 0;
    this.controller.abort();
  }

  get isRunning(): boolean {
    return this.running;
  }

  private pump(): void {
    if (!this.running) return;
    while (this.active < Math.min(MAX_CONCURRENCY, Math.max(1, this.opts.concurrency())) && this.items.length) {
      const reason = this.opts.gate?.() ?? null;
      if (reason) {
        this.held = reason;
        this.running = false;
        this.emit('idle', undefined);
        return;
      }
      const item = this.items.shift()!;
      this.active++;
      void this.process(item).finally(() => {
        this.active--;
        if (!this.items.length && !this.active) this.emit('idle', undefined);
        this.pump();
      });
    }
  }

  private async process(item: DownloadItem): Promise<void> {
    if (this.opts.skip?.(item)) {
      this.emit('finish', { item, outcome: 'skipped' });
      return;
    }
    // Space out the starts (not the downloads themselves)
    const now = Date.now();
    const at = Math.max(now, this.nextStart);
    this.nextStart = at + Math.max(0, this.opts.interval());
    if (at > now) await sleep(at - now, this.controller.signal);
    const signal = this.controller.signal;
    if (signal.aborted) {
      this.emit('finish', { item, outcome: 'canceled' });
      return;
    }
    this.emit('start', item);

    const maxAttempts = this.opts.maxAttempts ?? 3;
    let url = item.url;
    let last: DownloadResult = { ok: false };
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        last = await this.once(item, url, signal);
      } catch (error) {
        last = { ok: false, error: String((error as Error)?.message ?? error) };
      }
      if (last.ok) {
        this.emit('finish', { item, outcome: 'done', bytes: last.bytes ?? item.size });
        return;
      }
      if (last.canceled || signal.aborted) {
        this.emit('finish', { item, outcome: 'canceled', error: last.error });
        return;
      }
      if (last.serverFailed && item.retryUrl && url !== item.retryUrl) url = item.retryUrl;
      if (attempt < maxAttempts) await sleep(2000 * attempt, signal);
    }
    this.emit('finish', { item, outcome: 'failed', error: last.error });
  }

  private async once(item: DownloadItem, url: string | undefined, signal: AbortSignal): Promise<DownloadResult> {
    const platform = getPlatform();
    const conflict = this.opts.conflict();
    if (item.zip) {
      const blob = await makeZip(item.zip, signal);
      return platform.download({ blob, filename: item.filename, conflict, signal });
    }
    if (item.text) {
      const blob = new Blob([item.text.content], { type: item.text.mime });
      const result = await platform.download({ blob, filename: item.filename, conflict, signal });
      return { ...result, bytes: result.bytes ?? blob.size };
    }
    return platform.download({ url, filename: item.filename, conflict, signal });
  }
}
