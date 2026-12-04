import { isDarkPalette, parseColor, type PaletteBase } from '../services/siteTheme';
import { kitIconTokens } from './kit/tokens';

/**
 * Panel colours from a palette (the site theme presets, or the site theme itself when the panel
 * follows it). Plain hex values: the icon tokens are SVG data URLs and cannot use color-mix().
 */

const hex = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');

/** a mixed with b: t = 0 gives a, 1 gives b. */
export function mixHex(a: string, b: string, t: number): string {
  const x = parseColor(a) ?? { r: 0, g: 0, b: 0 };
  const y = parseColor(b) ?? { r: 0, g: 0, b: 0 };
  return `#${hex(x.r + (y.r - x.r) * t)}${hex(x.g + (y.g - x.g) * t)}${hex(x.b + (y.b - x.b) * t)}`;
}

/** Black or white, whichever reads better on the colour. */
export function readableOn(color: string): string {
  const c = parseColor(color);
  if (!c) return '#ffffff';
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  return lum > 0.4 ? '#111111' : '#ffffff';
}

/** Primary (buttons, checks, focus ring) in one colour. */
export function accentTokens(accent: string, muted: string): Record<string, string> {
  const on = readableOn(accent);
  return {
    '--pfd-primary': accent,
    '--pfd-primary-foreground': on,
    '--pfd-ring': accent,
    ...kitIconTokens(on, muted),
  };
}

/** Every kit colour token from a palette. */
export function paletteTokens(p: PaletteBase): Record<string, string> {
  const dark = isDarkPalette(p);
  const soft = mixHex(p.surface, p.text, dark ? 0.1 : 0.07);
  const border = mixHex(p.surface, p.text, dark ? 0.16 : 0.13);
  const muted = mixHex(p.text, p.bg, 0.38);
  return {
    '--pfd-background': p.bg,
    '--pfd-foreground': p.text,
    '--pfd-card': p.surface,
    '--pfd-card-foreground': p.text,
    '--pfd-popover': p.surface,
    '--pfd-popover-foreground': p.text,
    '--pfd-secondary': soft,
    '--pfd-secondary-foreground': p.text,
    '--pfd-muted': soft,
    '--pfd-muted-foreground': muted,
    '--pfd-accent': soft,
    '--pfd-accent-foreground': p.text,
    '--pfd-border': border,
    '--pfd-input': border,
    ...accentTokens(p.accent, muted),
  };
}

// The site theme module reports its palette here, so the panel can follow it
let sitePalette: PaletteBase | null = null;

export function setSitePalette(palette: PaletteBase | null): void {
  sitePalette = palette;
}

export function getSitePalette(): PaletteBase | null {
  return sitePalette;
}
