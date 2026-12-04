import { describe, expect, it } from 'vitest';
import { ApiError, RequestGate, parseRetryAfter, type WaitInfo } from '../src/api/gate';

/** A virtual clock: sleep() advances time instead of waiting. */
function clock() {
  let now = 1_000_000;
  const sleeps: number[] = [];
  return {
    now: () => now,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      now += ms;
    },
    advance: (ms: number) => (now += ms),
    sleeps,
  };
}

const ok = <T>(value: T) => async () => value;
const fail = (kind: ApiError['kind'], retryAfterMs?: number) => async () => {
  throw new ApiError(kind, kind, undefined, retryAfterMs);
};

describe('RequestGate', () => {
  it('keeps the interval (with jitter) between requests and runs one at a time', async () => {
    const c = clock();
    const gate = new RequestGate({ interval: () => 1000, now: c.now, sleep: c.sleep, random: () => 0.5 });
    let running = 0;
    let maxRunning = 0;
    const task = async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await Promise.resolve();
      running--;
      return c.now();
    };
    const times = await Promise.all([gate.run(task), gate.run(task), gate.run(task)]);
    expect(maxRunning).toBe(1);
    expect(times[1]! - times[0]!).toBe(1000);
    expect(times[2]! - times[1]!).toBe(1000);
  });

  it('applies ±20 % jitter', async () => {
    const c = clock();
    const low = new RequestGate({ interval: () => 1000, now: c.now, sleep: c.sleep, random: () => 0 });
    await low.run(ok(1));
    await low.run(ok(2));
    expect(c.sleeps.at(-1)).toBe(800);
    const high = new RequestGate({ interval: () => 1000, now: c.now, sleep: c.sleep, random: () => 0.999999 });
    await high.run(ok(1));
    await high.run(ok(2));
    expect(c.sleeps.at(-1)).toBeCloseTo(1200, 0);
  });

  it('honours Retry-After on 429 and slows down later requests', async () => {
    const c = clock();
    const waits: WaitInfo[] = [];
    const gate = new RequestGate({ interval: () => 1000, now: c.now, sleep: c.sleep, random: () => 0.5, onWait: (w) => waits.push(w) });
    let calls = 0;
    const value = await gate.run(async () => {
      if (calls++ === 0) throw new ApiError('429', 'rate', 429, 30_000);
      return 'ok';
    });
    expect(value).toBe('ok');
    expect(waits).toEqual([{ ms: 30_000, reason: 'rate', attempt: 1 }]);
    expect(gate.factor).toBe(2);
    await gate.run(ok('next'));
    expect(c.sleeps.at(-1)).toBe(2000);
  });

  it('backs off exponentially without Retry-After, capped, and gives up after maxRetries', async () => {
    const c = clock();
    const waits: number[] = [];
    const gate = new RequestGate({
      interval: () => 1000,
      now: c.now,
      sleep: c.sleep,
      random: () => 0.5,
      maxRetries: 4,
      rateBackoffMs: 60_000,
      rateBackoffMaxMs: 300_000,
      onWait: (w) => waits.push(w.ms),
    });
    await expect(gate.run(fail('rate'))).rejects.toMatchObject({ kind: 'rate' });
    expect(waits).toEqual([60_000, 120_000, 240_000, 300_000]);
    expect(gate.factor).toBe(8);
  });

  it('treats a failed fetch like a rate limit (Fanbox 429 has no CORS headers)', async () => {
    const c = clock();
    const waits: WaitInfo[] = [];
    const gate = new RequestGate({ interval: () => 1000, now: c.now, sleep: c.sleep, maxRetries: 1, onWait: (w) => waits.push(w) });
    await expect(gate.run(async () => Promise.reject(new TypeError('Failed to fetch')))).rejects.toMatchObject({ kind: 'network' });
    expect(waits[0]!.reason).toBe('rate');
  });

  it('does not retry 403 / 404', async () => {
    const c = clock();
    const gate = new RequestGate({ interval: () => 1000, now: c.now, sleep: c.sleep });
    let calls = 0;
    await expect(
      gate.run(async () => {
        calls++;
        throw new ApiError('404', 'gone', 404);
      }),
    ).rejects.toMatchObject({ kind: 'gone' });
    expect(calls).toBe(1);
    await expect(gate.run(fail('forbidden'))).rejects.toMatchObject({ kind: 'forbidden' });
  });

  it('retries 5xx with shorter waits and without slowing down', async () => {
    const c = clock();
    const waits: number[] = [];
    const gate = new RequestGate({ interval: () => 1000, now: c.now, sleep: c.sleep, serverBackoffMs: 10_000, onWait: (w) => waits.push(w.ms) });
    let calls = 0;
    await gate.run(async () => {
      if (calls++ < 2) throw new ApiError('500', 'server', 500);
      return 1;
    });
    expect(waits).toEqual([10_000, 20_000]);
    expect(gate.factor).toBe(1);
  });

  it('recovers speed after 10 good answers in a row', async () => {
    const c = clock();
    const gate = new RequestGate({ interval: () => 10, now: c.now, sleep: c.sleep, maxRetries: 1, rateBackoffMs: 10 });
    let first = true;
    await gate.run(async () => {
      if (first) {
        first = false;
        throw new ApiError('429', 'rate', 429);
      }
      return 1;
    });
    expect(gate.factor).toBe(2);
    for (let i = 0; i < 10; i++) await gate.run(ok(i));
    expect(gate.factor).toBe(1);
  });

  it('stops waiting when aborted', async () => {
    const gate = new RequestGate({ interval: () => 60_000 });
    await gate.run(ok(1));
    const controller = new AbortController();
    const pending = gate.run(ok(2), controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ kind: 'aborted' });
  });
});

describe('parseRetryAfter', () => {
  it('reads seconds and dates', () => {
    expect(parseRetryAfter('120', 0)).toBe(120_000);
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 0)).toBe(10_000);
    expect(parseRetryAfter(null, 0)).toBeUndefined();
    expect(parseRetryAfter('soon', 0)).toBeUndefined();
  });
});
