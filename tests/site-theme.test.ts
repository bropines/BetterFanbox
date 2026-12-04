import { describe, expect, it } from 'vitest';
import {
  backdropCss,
  isDarkPalette,
  mapColor,
  mapValue,
  paletteVars,
  parseColor,
  PRESETS,
  safeImageUrl,
  themeRule,
  userCss,
} from '../src/services/siteTheme';

const DARK = { dark: true, accent: true };

/** A minimal CSSStyleRule stand-in. */
function styleRule(selector: string, decls: Record<string, string>): CSSRule {
  const names = Object.keys(decls);
  const style = Object.assign([...names], { getPropertyValue: (p: string) => decls[p] ?? '' }) as unknown as CSSStyleDeclaration;
  return { type: 1, selectorText: selector, style } as unknown as CSSRule;
}

describe('site theme colours', () => {
  it('parses hex, rgb, rgba, space syntax and Tailwind alpha variables', () => {
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor('rgb(243, 245, 248)')).toEqual({ r: 243, g: 245, b: 248, a: 1 });
    expect(parseColor('rgba(0,0,0,0.1)')).toEqual({ r: 0, g: 0, b: 0, a: 0.1 });
    expect(parseColor('rgb(255 255 255/var(--tw-bg-opacity))')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor('rgb(0 0 0 / 50%)')?.a).toBe(0.5);
  });

  it('sorts Fanbox greys into roles', () => {
    expect(mapColor(parseColor('#fff')!, 'bg', DARK)).toBe('var(--pfd-t-surface)');
    expect(mapColor(parseColor('rgb(243,245,248)')!, 'bg', DARK)).toBe('var(--pfd-t-page)');
    expect(mapColor(parseColor('#333')!, 'text', DARK)).toBe('var(--pfd-t-text)');
    expect(mapColor(parseColor('#666')!, 'text', DARK)).toBe('var(--pfd-t-muted)');
    expect(mapColor(parseColor('#999')!, 'text', DARK)).toBe('var(--pfd-t-subtle)');
    expect(mapColor(parseColor('rgb(214,222,229)')!, 'border', DARK)).toBe('var(--pfd-t-border)');
  });

  it('keeps white text, dark overlays and leaves colours alone on light palettes', () => {
    expect(mapColor(parseColor('#fff')!, 'text', DARK)).toBeNull();
    expect(mapColor(parseColor('rgba(0,0,0,0.6)')!, 'bg', DARK)).toBeNull();
    expect(mapColor(parseColor('#e60033')!, 'text', { dark: false, accent: true })).toBeNull();
  });

  it('replaces Fanbox blue with the accent, unless kept', () => {
    expect(mapColor(parseColor('rgb(0,150,250)')!, 'bg', DARK)).toBe('var(--pfd-t-accent)');
    expect(mapColor(parseColor('rgb(0,150,250)')!, 'bg', { dark: true, accent: false })).toBeNull();
  });

  it('rewrites only the colours inside a value', () => {
    expect(mapValue('linear-gradient(rgba(255,255,255,0), #fff 60%)', 'bg', DARK)).toBe('linear-gradient(rgba(255,255,255,0), var(--pfd-t-surface) 60%)');
    expect(mapValue('none', 'bg', DARK)).toBeNull();
  });

  it('turns a style rule into !important overrides', () => {
    const css = themeRule(styleRule('.a', { 'background-color': '#fff', color: '#333', 'margin-top': '4px' }) as never, DARK);
    expect(css).toBe('.a{background-color:var(--pfd-t-surface) !important;color:var(--pfd-t-text) !important;}');
    expect(themeRule(styleRule('.b', { 'margin-top': '4px' }) as never, DARK)).toBe('');
  });
});

describe('palettes and backdrops', () => {
  it('knows dark from light palettes', () => {
    expect(isDarkPalette(PRESETS.find((p) => p.id === 'dark')!)).toBe(true);
    expect(isDarkPalette(PRESETS.find((p) => p.id === 'sepia')!)).toBe(false);
  });

  it('makes the page transparent over a backdrop', () => {
    const base = PRESETS[0]!;
    expect(paletteVars(base)).toContain('--pfd-t-page:var(--pfd-t-bg)');
    expect(paletteVars(base, { backdrop: true, surfaceOpacity: 80 })).toContain('--pfd-t-page:transparent');
  });

  it('accepts only http(s) and data:image pictures', () => {
    expect(safeImageUrl('javascript:alert(1)')).toBeNull();
    expect(safeImageUrl('https://x.test/a.png")}body{color:red')).toBe('url("https://x.test/a.png%22)}body{color:red")');
    expect(backdropCss({ kind: 'image', image: 'ftp://x' })).toBe('');
    expect(backdropCss({ kind: 'aurora' })).toContain('html::before');
  });

  it('wraps the CSS as UserCSS for fanbox.cc', () => {
    const file = userCss('a{}', 'Dark', '1.0.0');
    expect(file).toMatch(/^\/\* ==UserStyle==/);
    expect(file).toContain('@-moz-document domain("fanbox.cc")');
  });
});
