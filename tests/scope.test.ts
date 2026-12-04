import { describe, expect, it } from 'vitest';
import { onLanguageChange, reloadLanguage } from '../src/i18n';
import { resetSettingsForTests, writeRaw } from '../src/core/settings';
import { ALL_POSTS, daysAgo, isWholeList, outOfScope, pastScope, scopeFromSettings } from '../src/services/scope';
import { Emitter } from '../src/utils/emitter';

const base = { mode: 'all' as const, dateFrom: '', dateTo: '', idFrom: 0, idTo: 0, count: 20 };
const at = (date: string) => ({ id: '10', publishedDatetime: date });

describe('crawl scope', () => {
  it('reads only the fields of the chosen mode', () => {
    expect(isWholeList(scopeFromSettings({ ...base, dateFrom: '2026-01-01', count: 5 }))).toBe(true);
    expect(scopeFromSettings({ ...base, mode: 'count', count: 5 }).limit).toBe(5);
    const range = scopeFromSettings({ ...base, mode: 'date', dateFrom: '2026-01-01', dateTo: '2026-01-31' });
    expect(new Date(range.dateTo).getDate()).toBe(31);
    expect(scopeFromSettings({ ...base, mode: 'id', idFrom: 5, idTo: -3 })).toMatchObject({ idFrom: 5, idTo: 0 });
  });

  it('skips posts outside the range', () => {
    const scope = { ...ALL_POSTS, dateFrom: Date.parse('2026-02-01T00:00:00Z'), dateTo: Date.parse('2026-02-28T23:59:59Z') };
    expect(outOfScope(scope, at('2026-01-31T12:00:00Z'))).toBe(true);
    expect(outOfScope(scope, at('2026-02-10T12:00:00Z'))).toBe(false);
    expect(outOfScope(scope, at('2026-03-01T12:00:00Z'))).toBe(true);
    expect(outOfScope({ ...ALL_POSTS, idFrom: 11 }, at('2026-02-10T12:00:00Z'))).toBe(true);
    expect(outOfScope({ ...ALL_POSTS, idTo: 10 }, at('2026-02-10T12:00:00Z'))).toBe(false);
  });

  it('stops paging by the last post of a page, not a pinned one at the top', () => {
    const scope = { ...ALL_POSTS, dateFrom: Date.parse('2026-02-01T00:00:00Z') };
    expect(pastScope(scope, [at('2025-01-01T00:00:00Z'), at('2026-02-05T00:00:00Z')])).toBe(false);
    expect(pastScope(scope, [at('2026-02-05T00:00:00Z'), at('2026-01-05T00:00:00Z')])).toBe(true);
    expect(pastScope(ALL_POSTS, [at('2000-01-01T00:00:00Z')])).toBe(false);
  });

  it('presets count back from today', () => {
    expect(daysAgo(7, new Date(2026, 11, 4))).toBe('2026-11-27');
  });
});

describe('listeners that re-subscribe while being called', () => {
  it('a language switch calls each listener once (the settings dialog reopens itself)', () => {
    resetSettingsForTests();
    let calls = 0;
    const reopen = () => {
      calls++;
      off();
      off = onLanguageChange(reopen);
      if (calls > 50) throw new Error('loop');
    };
    let off = onLanguageChange(reopen);
    writeRaw('mod.core.lang', 'ru');
    reloadLanguage();
    writeRaw('mod.core.lang', 'en');
    reloadLanguage();
    off();
    expect(calls).toBe(2);
  });

  it('the emitter does the same', () => {
    const e = new Emitter<{ x: number }>();
    let calls = 0;
    const fn = () => {
      calls++;
      off();
      off = e.on('x', fn);
    };
    let off = e.on('x', fn);
    e.emit('x', 1);
    expect(calls).toBe(1);
  });
});
