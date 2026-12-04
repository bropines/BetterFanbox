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

describe('early theme rules', async () => {
  const { loadEarlyRules, saveEarlyRules } = await import('../src/services/earlyTheme');
  const { themeSheetRules } = await import('../src/services/siteTheme');

  it('keeps the rules for one brightness and accent choice', () => {
    saveEarlyRules('true|true', ['.a{color:var(--pfd-t-text) !important;}']);
    expect(loadEarlyRules('true|true')).toEqual(['.a{color:var(--pfd-t-text) !important;}']);
    expect(loadEarlyRules('false|true')).toEqual([]);
    saveEarlyRules('true|true', null);
    expect(loadEarlyRules('true|true')).toEqual([]);
  });

  it('themes a sheet into one string per rule', () => {
    const style = document.createElement('style');
    style.textContent = '.card{background-color:#ffffff;color:#000} .plain{margin:0} @media (min-width:1px){.x{color:#000}}';
    document.head.append(style);
    const rules = themeSheetRules([style.sheet!], { dark: true, accent: true });
    style.remove();
    expect(rules.length).toBe(2);
    expect(rules[0]).toMatch(/^\.card\{/);
    expect(rules[1]).toMatch(/^@media/);
  });
});
