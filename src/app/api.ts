import { FanboxApi } from '../api/fanbox';
import { getModuleSetting } from '../core/registry';
import { Emitter } from '../utils/emitter';

/**
 * The one API client of the page. Its gate keeps the request rhythm across every task, so starting
 * a second task (or a fan card) never doubles the rate.
 */

export const apiEvents = new Emitter<{ wait: { ms: number; reason: string } }>();

/** Normal mode never goes below 1 s between API requests; the advanced "faster" mode allows 0.3 s. */
export function apiInterval(): number {
  const fast = getModuleSetting<boolean>('download', 'fastMode');
  const seconds = getModuleSetting<number>('download', 'crawlInterval');
  return Math.max(fast ? 0.3 : 1, seconds) * 1000;
}

let api: FanboxApi | null = null;

export function getApi(): FanboxApi {
  if (!api) {
    api = new FanboxApi({
      interval: apiInterval,
      onWait: ({ ms, reason }) => apiEvents.emit('wait', { ms, reason }),
    });
  }
  return api;
}
