import type { PostListItem } from '../api/types';

/**
 * Which posts of a list a task takes: all of them, a publication date range, a post ID range, or the
 * newest N. Lists from Fanbox come newest first, so a date range also tells where to stop paging:
 * pages older than the start of the range are never requested.
 */

export type ScopeMode = 'all' | 'date' | 'id' | 'count';

export interface CrawlScope {
  /** ms since epoch, 0 = no bound */
  dateFrom: number;
  dateTo: number;
  /** post IDs, 0 = no bound */
  idFrom: number;
  idTo: number;
  /** newest N posts that pass the filters (per creator when crawling several), 0 = no limit */
  limit: number;
}

export const ALL_POSTS: CrawlScope = { dateFrom: 0, dateTo: 0, idFrom: 0, idTo: 0, limit: 0 };

export interface ScopeSettings {
  mode: ScopeMode;
  dateFrom: string;
  dateTo: string;
  idFrom: number;
  idTo: number;
  count: number;
}

const day = (value: string, endOfDay: boolean) => {
  if (!value) return 0;
  const ms = Date.parse(value + (endOfDay ? 'T23:59:59.999' : 'T00:00:00'));
  return Number.isFinite(ms) ? ms : 0;
};

/** The scope the panel settings describe (only the fields of the chosen mode count). */
export function scopeFromSettings(s: ScopeSettings): CrawlScope {
  switch (s.mode) {
    case 'date':
      return { ...ALL_POSTS, dateFrom: day(s.dateFrom, false), dateTo: day(s.dateTo, true) };
    case 'id':
      return { ...ALL_POSTS, idFrom: Math.max(0, Math.floor(s.idFrom || 0)), idTo: Math.max(0, Math.floor(s.idTo || 0)) };
    case 'count':
      return { ...ALL_POSTS, limit: Math.max(0, Math.floor(s.count || 0)) };
    default:
      return ALL_POSTS;
  }
}

export function isWholeList(scope: CrawlScope): boolean {
  return !scope.dateFrom && !scope.dateTo && !scope.idFrom && !scope.idTo && !scope.limit;
}

/** Skips a list item outside the date or ID range (the limit is counted by the caller). */
export function outOfScope(scope: CrawlScope, item: Pick<PostListItem, 'id' | 'publishedDatetime'>): boolean {
  if (scope.dateFrom || scope.dateTo) {
    const time = Date.parse(item.publishedDatetime);
    if (scope.dateFrom && time < scope.dateFrom) return true;
    if (scope.dateTo && time > scope.dateTo) return true;
  }
  if (scope.idFrom || scope.idTo) {
    const id = Number(item.id);
    if (scope.idFrom && id < scope.idFrom) return true;
    if (scope.idTo && id > scope.idTo) return true;
  }
  return false;
}

/**
 * After a page: true when the following pages can only hold older posts than the range wants. Judged
 * by the last item, so a pinned old post at the top of a page does not end the crawl early.
 */
export function pastScope(scope: CrawlScope, items: Array<Pick<PostListItem, 'publishedDatetime'>>): boolean {
  if (!scope.dateFrom || !items.length) return false;
  const last = Date.parse(items[items.length - 1]!.publishedDatetime);
  return Number.isFinite(last) && last < scope.dateFrom;
}

/** YYYY-MM-DD in local time, for date inputs and presets. */
export function isoDay(when: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`;
}

/** The start of a "last N days" preset. */
export function daysAgo(days: number, now = new Date()): string {
  const start = new Date(now);
  start.setDate(start.getDate() - days);
  return isoDay(start);
}
