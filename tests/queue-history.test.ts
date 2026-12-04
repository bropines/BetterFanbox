import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryPlatform, setPlatform } from '../src/platform';
import type { DownloadRequest } from '../src/platform/types';
import { exportHistory, flushHistory, hasFile, importHistory, isPostDone, loadHistory, recordFile, recordPost, resetHistoryForTests } from '../src/services/history';
import { DownloadQueue, type DownloadItem } from '../src/services/queue';

const item = (id: string, extra: Partial<DownloadItem> = {}): DownloadItem => ({
  id,
  postId: 'p',
  filename: `fanbox/a/${id}.jpg`,
  url: `https://downloads.fanbox.cc/images/post/1/${id}.jpg`,
  key: `images/post/1/${id}.jpg`,
  ...extra,
});

function drain(queue: DownloadQueue): Promise<void> {
  return new Promise((resolve) => queue.on('idle', () => resolve()));
}

describe('download queue', () => {
  afterEach(() => setPlatform(memoryPlatform()));

  it('never runs more than 3 downloads at once, even when asked for more', async () => {
    let active = 0;
    let peak = 0;
    setPlatform(
      memoryPlatform({
        download: async () => {
          active++;
          peak = Math.max(peak, active);
          await new Promise((r) => setTimeout(r, 5));
          active--;
          return { ok: true, bytes: 1 };
        },
      }),
    );
    const queue = new DownloadQueue({ concurrency: () => 10, interval: () => 0, conflict: () => 'uniquify' });
    const done: string[] = [];
    queue.on('finish', ({ item: it, outcome }) => outcome === 'done' && done.push(it.id));
    queue.start();
    const idle = drain(queue);
    queue.add(Array.from({ length: 12 }, (_, i) => item(String(i))));
    await idle;
    expect(done).toHaveLength(12);
    expect(peak).toBeLessThanOrEqual(3);
  });

  it('skips what the skip callback marks as downloaded', async () => {
    const calls: string[] = [];
    setPlatform(memoryPlatform({ download: async (r: DownloadRequest) => (calls.push(r.filename), { ok: true }) }));
    const queue = new DownloadQueue({ concurrency: () => 2, interval: () => 0, conflict: () => 'uniquify', skip: (i) => i.id === 'b' });
    const outcomes: Record<string, string> = {};
    queue.on('finish', ({ item: it, outcome }) => (outcomes[it.id] = outcome));
    queue.start();
    const idle = drain(queue);
    queue.add([item('a'), item('b'), item('c')]);
    await idle;
    expect(outcomes).toEqual({ a: 'done', b: 'skipped', c: 'done' });
    expect(calls).not.toContain('fanbox/a/b.jpg');
  });

  it('retries with the thumbnail when the server refuses the original', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const urls: string[] = [];
    setPlatform(
      memoryPlatform({
        download: async (r: DownloadRequest) => {
          urls.push(r.url!);
          return r.url!.includes('thumb') ? { ok: true } : { ok: false, serverFailed: true, error: 'SERVER_FAILED' };
        },
      }),
    );
    const queue = new DownloadQueue({ concurrency: () => 1, interval: () => 0, conflict: () => 'uniquify' });
    let outcome = '';
    queue.on('finish', (e) => (outcome = e.outcome));
    queue.start();
    const idle = drain(queue);
    queue.add([item('x', { retryUrl: 'https://downloads.fanbox.cc/images/post/1/thumb/x.jpg' })]);
    await vi.advanceTimersByTimeAsync(5000);
    await idle;
    vi.useRealTimers();
    expect(outcome).toBe('done');
    expect(urls).toHaveLength(2);
    expect(urls[1]).toContain('thumb');
  });

  it('holds before the next file when the gate says so', async () => {
    let bytes = 0;
    setPlatform(memoryPlatform({ download: async () => ((bytes += 10), { ok: true, bytes: 10 }) }));
    const queue = new DownloadQueue({
      concurrency: () => 1,
      interval: () => 0,
      conflict: () => 'uniquify',
      gate: () => (bytes >= 20 ? 'limit' : null),
    });
    queue.start();
    const idle = drain(queue);
    queue.add([item('1'), item('2'), item('3'), item('4')]);
    await idle;
    expect(bytes).toBe(20);
    expect(queue.holdReason).toBe('limit');
    expect(queue.pending).toBe(2);
  });

  it('cancels waiting and running items on stop', async () => {
    setPlatform(
      memoryPlatform({
        download: (r: DownloadRequest) =>
          new Promise((resolve) => r.signal?.addEventListener('abort', () => resolve({ ok: false, canceled: true }))),
      }),
    );
    const queue = new DownloadQueue({ concurrency: () => 1, interval: () => 0, conflict: () => 'uniquify' });
    const outcomes: string[] = [];
    queue.on('finish', (e) => outcomes.push(e.outcome));
    queue.start();
    queue.add([item('a'), item('b')]);
    await new Promise((r) => setTimeout(r, 5));
    queue.stop();
    await new Promise((r) => setTimeout(r, 5));
    expect(outcomes).toEqual(['canceled']);
    expect(queue.pending).toBe(0);
  });
});

describe('history', () => {
  beforeEach(() => {
    setPlatform(memoryPlatform());
    resetHistoryForTests();
  });

  it('records files and posts', async () => {
    await loadHistory();
    recordFile('images/post/1/a.jpg');
    recordPost('10', '2026-01-01T00:00:00+09:00');
    expect(hasFile('images/post/1/a.jpg')).toBe(true);
    expect(isPostDone('10', '2026-01-01T00:00:00+09:00')).toBe(true);
    // An edited post counts as new again
    expect(isPostDone('10', '2026-02-01T00:00:00+09:00')).toBe(false);
  });

  it('imports the old [{url}] export and strips the host', async () => {
    const added = await importHistory([
      { url: 'https://downloads.fanbox.cc/images/post/1/a.jpg' },
      { url: 'https://downloads.fanbox.cc/images/post/1/a.jpg' },
      { url: 'https://downloads.fanbox.cc/files/post/1/b.zip' },
    ]);
    expect(added).toBe(2);
    expect(hasFile('images/post/1/a.jpg')).toBe(true);
    expect(hasFile('files/post/1/b.zip')).toBe(true);
  });

  it('round-trips its own export and survives a reload', async () => {
    await loadHistory();
    recordFile('images/post/1/a.jpg');
    recordPost('10', 'u1');
    const data = await exportHistory();
    await flushHistory();
    resetHistoryForTests();
    await loadHistory();
    expect(hasFile('images/post/1/a.jpg')).toBe(true);
    setPlatform(memoryPlatform());
    resetHistoryForTests();
    expect(await importHistory(data)).toBe(1);
    expect(isPostDone('10', 'u1')).toBe(true);
  });

  it('rejects unknown files', async () => {
    await expect(importHistory({ hello: 1 })).rejects.toThrow();
  });
});
