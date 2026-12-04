import { afterEach, describe, expect, it } from 'vitest';
import { dropEarlyTheme, EARLY_MAX_CHARS, EARLY_STYLE_ID, paintEarlyTheme, saveEarlyTheme } from '../src/services/earlyTheme';

const early = () => document.getElementById(EARLY_STYLE_ID);

describe('early theme', () => {
  afterEach(() => {
    dropEarlyTheme();
    saveEarlyTheme(null);
  });

  it('paints the cached theme once and drops it', () => {
    paintEarlyTheme();
    expect(early()).toBeNull();
    saveEarlyTheme('html{background:#111}');
    paintEarlyTheme();
    paintEarlyTheme();
    expect(document.querySelectorAll(`#${EARLY_STYLE_ID}`)).toHaveLength(1);
    expect(early()!.textContent).toBe('html{background:#111}');
    dropEarlyTheme();
    expect(early()).toBeNull();
  });

  it('forgets the cache when told to or when it is too big', () => {
    saveEarlyTheme('a{}');
    saveEarlyTheme(null);
    paintEarlyTheme();
    expect(early()).toBeNull();
    saveEarlyTheme('x'.repeat(EARLY_MAX_CHARS + 1));
    paintEarlyTheme();
    expect(early()).toBeNull();
  });
});
