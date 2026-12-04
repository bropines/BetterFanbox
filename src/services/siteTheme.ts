/**
 * Site themes for fanbox.cc.
 *
 * Fanbox has no CSS variables and its class names are hashed (styled-components), so a theme
 * cannot just override a few colours. Instead the page's own style rules are read through the
 * CSSOM, and every colour in them is sorted into a role by property and lightness: page
 * background, card, raised surface, border, text, secondary text, accent. Each role becomes a
 * CSS variable (`--pfd-t-*`), so a palette is only a handful of values and the generated rules
 * stay the same when the palette changes.
 */

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

// ---- palettes ------------------------------------------------------------------------------

export interface PaletteBase {
  bg: string;
  surface: string;
  text: string;
  accent: string;
}

export interface ThemePreset extends PaletteBase {
  id: string;
  /** English fallback; translated through the module's option labels. */
  label: string;
}

export const PRESETS: ThemePreset[] = [
  { id: 'dark', label: 'Dark', bg: '#111113', surface: '#1b1b1f', text: '#e6e6ea', accent: '#3ea6ff' },
  { id: 'midnight', label: 'Midnight (OLED black)', bg: '#000000', surface: '#0d0d0f', text: '#e4e4e7', accent: '#4cc2ff' },
  { id: 'dim', label: 'Dim blue', bg: '#15202b', surface: '#1c2a38', text: '#e1e8ed', accent: '#1d9bf0' },
  { id: 'nord', label: 'Nord', bg: '#2e3440', surface: '#3b4252', text: '#eceff4', accent: '#88c0d0' },
  { id: 'dusk', label: 'Dusk (violet)', bg: '#17141f', surface: '#221d2d', text: '#ece6f5', accent: '#c084fc' },
  { id: 'forest', label: 'Forest', bg: '#0f1712', surface: '#17221b', text: '#e3efe6', accent: '#4ade80' },
  { id: 'rose', label: 'Rose', bg: '#1a1215', surface: '#251a1e', text: '#f3e6ea', accent: '#fb7185' },
  { id: 'coffee', label: 'Coffee', bg: '#1c1714', surface: '#27201b', text: '#efe5da', accent: '#f0a35e' },
  { id: 'sepia', label: 'Sepia (light)', bg: '#efe6d6', surface: '#faf5eb', text: '#3d3326', accent: '#b5651d' },
  { id: 'paper', label: 'Soft light', bg: '#e9ecf0', surface: '#f6f7f9', text: '#1f2328', accent: '#0a7fd0' },
];

export const ACCENTS: Record<string, string> = {
  fanbox: '#0096fa',
  blue: '#3b82f6',
  cyan: '#06b6d4',
  green: '#22c55e',
  yellow: '#eab308',
  orange: '#f97316',
  red: '#ef4444',
  pink: '#ec4899',
  violet: '#8b5cf6',
};

export function parseHex(hex: string): Rgba | null {
  const m = /^#?([0-9a-f]{3,8})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1]!;
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
  if (h.length !== 6 && h.length !== 8) return null;
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
}

function luminance({ r, g, b }: Rgba): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Whether a palette is dark (light text on a dark page). */
export function isDarkPalette(base: PaletteBase): boolean {
  const bg = parseHex(base.bg);
  return bg ? luminance(bg) < 0.3 : true;
}

/** The `--pfd-t-*` variables of a palette. Raised surfaces, borders and muted text are derived. */
export function paletteVars(base: PaletteBase, opts: { backdrop?: boolean; surfaceOpacity?: number } = {}): string {
  const dark = isDarkPalette(base);
  const mix = (a: string, pa: number, b: string) => `color-mix(in srgb, ${a} ${pa}%, ${b})`;
  const t = 'var(--pfd-t-text)';
  const s = 'var(--pfd-t-surface-solid)';
  const op = Math.min(100, Math.max(30, opts.surfaceOpacity ?? 100));
  const glass = (v: string) => (opts.backdrop && op < 100 ? mix(v, op, 'transparent') : v);
  const vars: Record<string, string> = {
    '--pfd-t-bg': base.bg,
    '--pfd-t-surface-solid': base.surface,
    '--pfd-t-text': base.text,
    '--pfd-t-accent': base.accent,
    '--pfd-t-accent-text': luminance(parseHex(base.accent) ?? { r: 0, g: 150, b: 250, a: 1 }) > 0.45 ? '#111' : '#fff',
    // The page background goes transparent over a backdrop picture, cards turn glassy
    '--pfd-t-page': opts.backdrop ? 'transparent' : 'var(--pfd-t-bg)',
    '--pfd-t-surface': glass(s),
    '--pfd-t-surface2': glass(mix(s, dark ? 90 : 94, t)),
    '--pfd-t-surface3': glass(mix(s, dark ? 82 : 88, t)),
    '--pfd-t-border': mix(s, dark ? 84 : 86, t),
    '--pfd-t-border-strong': mix(s, dark ? 70 : 72, t),
    '--pfd-t-muted': mix(t, dark ? 68 : 72, s),
    '--pfd-t-subtle': mix(t, dark ? 48 : 52, s),
    '--pfd-t-hover': mix(t, dark ? 7 : 5, 'transparent'),
  };
  return `:root{${Object.entries(vars)
    .map(([k, v]) => `${k}:${v};`)
    .join('')}color-scheme:${dark ? 'dark' : 'light'};}`;
}

// ---- colour parsing ------------------------------------------------------------------------

const NAMED: Record<string, Rgba> = {
  white: { r: 255, g: 255, b: 255, a: 1 },
  black: { r: 0, g: 0, b: 0, a: 1 },
};

/** Colour tokens inside a declaration value: #hex, rgb()/rgba() (comma or space syntax), white, black. */
const TOKEN = /#[0-9a-f]{3,8}\b|rgba?\(\s*[\d.]+%?\s*[,\s]\s*[\d.]+%?\s*[,\s]\s*[\d.]+%?\s*(?:[,/]\s*(?:[^()]|\([^()]*\))*)?\)|\b(?:white|black)\b/gi;

export function parseColor(token: string): Rgba | null {
  const lower = token.toLowerCase();
  if (NAMED[lower]) return { ...NAMED[lower]! };
  if (lower.startsWith('#')) return parseHex(lower);
  const m = /^rgba?\(\s*([\d.]+)(%?)\s*[,\s]\s*([\d.]+)(%?)\s*[,\s]\s*([\d.]+)(%?)\s*(?:[,/]\s*((?:[^()]|\([^()]*\))*))?\)$/.exec(lower);
  if (!m) return null;
  const ch = (v: string, pct: string) => Math.round(pct ? (parseFloat(v) * 255) / 100 : parseFloat(v));
  let a = 1;
  const alpha = m[7]?.trim();
  // Tailwind writes rgb(r g b / var(--tw-bg-opacity)): the variable is almost always 1
  if (alpha && !alpha.startsWith('var(')) a = alpha.endsWith('%') ? parseFloat(alpha) / 100 : parseFloat(alpha);
  if (!Number.isFinite(a)) a = 1;
  return { r: ch(m[1]!, m[2]!), g: ch(m[3]!, m[4]!), b: ch(m[5]!, m[6]!), a };
}

function hsl({ r, g, b }: Rgba): { h: number; s: number; l: number; chroma: number } {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === R) h = ((G - B) / d) % 6;
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h, s, l, chroma: d };
}

// ---- mapping -------------------------------------------------------------------------------

export type Role = 'bg' | 'text' | 'border' | 'shadow';

const PROPS: Record<string, Role> = {
  color: 'text',
  fill: 'text',
  stroke: 'text',
  'caret-color': 'text',
  'text-decoration-color': 'text',
  '-webkit-text-fill-color': 'text',
  'background-color': 'bg',
  'background-image': 'bg',
  'border-top-color': 'border',
  'border-right-color': 'border',
  'border-bottom-color': 'border',
  'border-left-color': 'border',
  'outline-color': 'border',
  'column-rule-color': 'border',
  'box-shadow': 'shadow',
};

export interface MapOptions {
  dark: boolean;
  /** Replace Fanbox blue with the palette accent. */
  accent: boolean;
}

const v = (name: string, alpha = 1) =>
  alpha >= 0.995 ? `var(--pfd-t-${name})` : `color-mix(in srgb, var(--pfd-t-${name}) ${Math.round(alpha * 100)}%, transparent)`;

/** Fanbox blue rgb(0,150,250) and its hover shades. */
function isFanboxBlue(h: number, s: number, l: number): boolean {
  return h >= 192 && h <= 216 && s > 0.6 && l > 0.3 && l < 0.72;
}

/** The replacement for one colour, or null to keep it. */
export function mapColor(c: Rgba, role: Role, opts: MapOptions): string | null {
  if (c.a === 0) return null;
  const { h, s, l, chroma } = hsl(c);
  const neutral = chroma < 0.1 || s < 0.12;

  if (!neutral) {
    if (opts.accent && isFanboxBlue(h, s, l)) return role === 'text' && l > 0.9 ? null : v('accent', c.a);
    if (!opts.dark) return null;
    // Pale tinted panels (info boxes, selected rows) become a dark tint of the same hue
    if (role === 'bg' && l > 0.85) return `color-mix(in srgb, hsl(${Math.round(h)} 70% 50%) ${Math.round(14 * c.a)}%, var(--pfd-t-surface-solid))`;
    // Dark coloured text would vanish on a dark page: lift it
    if (role === 'text' && l < 0.4) return `hsl(${Math.round(h)} ${Math.round(Math.min(s, 0.8) * 100)}% 70%${c.a < 1 ? ` / ${c.a}` : ''})`;
    return null;
  }

  // Translucent black or white: tints and overlays
  if (c.a < 1) {
    if (l < 0.25) {
      if (role === 'bg') return c.a >= 0.35 ? null : opts.dark ? v('text', Math.min(1, c.a * 1.6)) : null;
      if (role === 'shadow') return opts.dark ? `rgba(0,0,0,${Math.min(1, c.a * 2).toFixed(2)})` : null;
      if (role === 'border') return opts.dark ? v('text', Math.min(1, c.a * 1.4)) : null;
      return v(l < 0.15 ? 'text' : 'muted', Math.max(c.a, 0.5));
    }
    if (l > 0.85) {
      if (role === 'bg') return v('surface', c.a);
      if (role === 'text') return null;
      return opts.dark ? v('border', c.a) : null;
    }
  }

  switch (role) {
    case 'bg':
      if (l >= 0.985) return v('surface');
      if (l >= 0.94) return v('page');
      if (l >= 0.86) return v('surface2');
      if (l >= 0.6) return v('surface3');
      return null; // dark blocks (tooltips, overlays) keep their colour
    case 'text':
      if (l <= 0.3) return v('text', c.a);
      if (l <= 0.55) return v('muted', c.a);
      if (l <= 0.8) return v('subtle', c.a);
      return null; // white text sits on coloured buttons
    case 'border':
      if (l >= 0.8) return v('border', c.a);
      if (l >= 0.55) return v('border-strong', c.a);
      return null;
    case 'shadow':
      if (l >= 0.8) return v('border', c.a);
      return opts.dark && l < 0.25 ? `rgba(0,0,0,${Math.min(1, c.a * 2).toFixed(2)})` : null;
  }
}

/** A declaration value with its colours replaced, or null when nothing changed. */
export function mapValue(value: string, role: Role, opts: MapOptions): string | null {
  let changed = false;
  const out = value.replace(TOKEN, (token) => {
    const color = parseColor(token);
    const next = color ? mapColor(color, role, opts) : null;
    if (next === null) return token;
    changed = true;
    return next;
  });
  return changed ? out : null;
}

// ---- stylesheets ---------------------------------------------------------------------------

type RuleLike = CSSRule & { cssRules?: CSSRuleList; style?: CSSStyleDeclaration; selectorText?: string; conditionText?: string };

const CSS_STYLE_RULE = 1;
const CSS_MEDIA_RULE = 4;
const CSS_SUPPORTS_RULE = 12;

/** Theme rules for one style rule (or a grouping rule and its children). */
export function themeRule(rule: RuleLike, opts: MapOptions, cache?: WeakMap<CSSRule, string>): string {
  const cached = cache?.get(rule);
  if (cached !== undefined) return cached;
  let out = '';
  if (rule.type === CSS_STYLE_RULE && rule.style && rule.selectorText) {
    const style = rule.style;
    let body = '';
    for (let i = 0; i < style.length; i++) {
      const prop = style[i]!;
      const role = PROPS[prop];
      if (!role) continue;
      const mapped = mapValue(style.getPropertyValue(prop), role, opts);
      if (mapped) body += `${prop}:${mapped} !important;`;
    }
    if (body) out = `${rule.selectorText}{${body}}`;
  } else if ((rule.type === CSS_MEDIA_RULE || rule.type === CSS_SUPPORTS_RULE) && rule.cssRules) {
    let inner = '';
    for (const child of Array.from(rule.cssRules)) inner += themeRule(child as RuleLike, opts, cache);
    if (inner) out = `${rule.type === CSS_MEDIA_RULE ? '@media' : '@supports'} ${rule.conditionText ?? ''}{${inner}}`;
  }
  cache?.set(rule, out);
  return out;
}

/** Readable sheets of the page, our own left out. */
export function pageSheets(doc: Document): CSSStyleSheet[] {
  const sheets: CSSStyleSheet[] = [];
  for (const sheet of Array.from(doc.styleSheets)) {
    const owner = sheet.ownerNode as HTMLElement | null;
    if (owner?.id?.startsWith('pfd-') || owner?.hasAttribute?.('data-pfd')) continue;
    try {
      void sheet.cssRules; // throws for cross-origin sheets
      sheets.push(sheet);
    } catch {
      /* cross-origin: skipped */
    }
  }
  return sheets;
}

/** Cheap fingerprint: changes when sheets or rules are added (styled-components inserts rules). */
export function sheetSignature(sheets: CSSStyleSheet[]): string {
  let total = 0;
  for (const sheet of sheets) {
    try {
      total += sheet.cssRules.length;
    } catch {
      /* ignore */
    }
  }
  return `${sheets.length}:${total}`;
}

/** Theme rules of the sheets, one string per top-level rule (empty ones left out). */
export function themeSheetRules(sheets: CSSStyleSheet[], opts: MapOptions, cache?: WeakMap<CSSRule, string>): string[] {
  const out: string[] = [];
  for (const sheet of sheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) {
      const themed = themeRule(rule as RuleLike, opts, cache);
      if (themed) out.push(themed);
    }
  }
  return out;
}

export function themeSheets(sheets: CSSStyleSheet[], opts: MapOptions, cache?: WeakMap<CSSRule, string>): string {
  let out = '';
  for (const sheet of sheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) out += themeRule(rule as RuleLike, opts, cache);
  }
  return out;
}

/** Rules for what the remap cannot see: the page itself, form fields, scrollbars, selection. */
export const BASE_CSS = `
html{background-color:var(--pfd-t-bg)!important;scrollbar-color:var(--pfd-t-border-strong) var(--pfd-t-bg);}
body{background-color:var(--pfd-t-page)!important;color:var(--pfd-t-text);}
::selection{background:color-mix(in srgb,var(--pfd-t-accent) 40%,transparent);}
input,textarea,select{background-color:var(--pfd-t-surface2);color:var(--pfd-t-text);border-color:var(--pfd-t-border);}
input::placeholder,textarea::placeholder{color:var(--pfd-t-subtle)!important;}
a{caret-color:var(--pfd-t-accent);}
`;

/**
 * Dark palettes only: dark artwork drawn as background pictures. styled-components class names
 * keep the component name before the hash ("FanboxBrand-sc-…"), which survives site updates.
 */
export const DARK_EXTRA_CSS = `
[class*="FanboxBrand-sc-"]{filter:invert(1) hue-rotate(180deg) brightness(1.15);}
`;

// ---- backdrops -----------------------------------------------------------------------------

export type BackdropKind = 'none' | 'aurora' | 'sunset' | 'ocean' | 'nebula' | 'dots' | 'grid' | 'image';

export interface Backdrop {
  kind: BackdropKind;
  image?: string;
  /** px */
  blur?: number;
  /** 0–90: how much the picture is darkened (or lightened on light palettes) toward the page colour. */
  dim?: number;
}

const tint = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/** A CSS url() for a user picture: only http(s) and data:image URLs, quotes escaped. */
export function safeImageUrl(url: string): string | null {
  const u = url.trim();
  if (!/^(https?:\/\/|data:image\/(png|jpe?g|gif|webp|avif);base64,)/i.test(u)) return null;
  return `url("${u.replace(/["\\\n\r]/g, (ch) => encodeURIComponent(ch))}")`;
}

export function backdropLayers(b: Backdrop): string | null {
  switch (b.kind) {
    case 'aurora':
      return [
        `radial-gradient(60% 50% at 12% 8%, ${tint('var(--pfd-t-accent)', 32)}, transparent 70%)`,
        `radial-gradient(45% 40% at 88% 18%, ${tint('#a855f7', 26)}, transparent 70%)`,
        `radial-gradient(60% 55% at 50% 105%, ${tint('#14b8a6', 22)}, transparent 70%)`,
      ].join(',');
    case 'sunset':
      return `linear-gradient(165deg, ${tint('#f97316', 22)}, ${tint('#db2777', 16)} 45%, ${tint('#7c3aed', 18)})`;
    case 'ocean':
      return `linear-gradient(180deg, ${tint('#0ea5e9', 18)}, ${tint('#1e3a8a', 24)})`;
    case 'nebula':
      return [
        `radial-gradient(40% 35% at 75% 25%, ${tint('#ec4899', 24)}, transparent 70%)`,
        `radial-gradient(45% 40% at 20% 70%, ${tint('#6366f1', 26)}, transparent 70%)`,
        `radial-gradient(30% 30% at 55% 55%, ${tint('var(--pfd-t-accent)', 14)}, transparent 70%)`,
      ].join(',');
    case 'dots':
      return `radial-gradient(${tint('var(--pfd-t-text)', 16)} 1px, transparent 1.6px) 0 0/22px 22px`;
    case 'grid':
      return [
        `linear-gradient(${tint('var(--pfd-t-text)', 7)} 1px, transparent 1px) 0 0/32px 32px`,
        `linear-gradient(90deg, ${tint('var(--pfd-t-text)', 7)} 1px, transparent 1px) 0 0/32px 32px`,
      ].join(',');
    case 'image': {
      const url = b.image ? safeImageUrl(b.image) : null;
      if (!url) return null;
      const dim = Math.min(90, Math.max(0, b.dim ?? 40));
      const veil = tint('var(--pfd-t-bg)', dim);
      return `linear-gradient(${veil}, ${veil}), ${url} center/cover no-repeat`;
    }
    default:
      return null;
  }
}

/** CSS for a backdrop behind the page, or '' for none. */
export function backdropCss(b: Backdrop): string {
  const layers = backdropLayers(b);
  if (!layers) return '';
  const blur = b.kind === 'image' ? Math.min(40, Math.max(0, b.blur ?? 0)) : 0;
  const bleed = blur ? `${-blur * 2}px` : '0';
  return `html::before{content:"";position:fixed;inset:${bleed};z-index:-1;pointer-events:none;background:${layers};background-color:var(--pfd-t-bg);${
    blur ? `filter:blur(${blur}px);` : ''
  }}`;
}

// ---- Stylus --------------------------------------------------------------------------------

/** A UserCSS file for Stylus: a snapshot of the current theme. */
export function userCss(css: string, name: string, version: string): string {
  return `/* ==UserStyle==
@name         Fanbox: ${name}
@namespace    github.com/bropines/BetterFanbox
@version      ${version}
@description  Site theme exported from BetterFanbox. Fanbox renames its classes on updates; export again then.
@license      GPL-3.0-or-later
==/UserStyle== */

@-moz-document domain("fanbox.cc") {
${css}
}
`;
}
