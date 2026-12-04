import { getModuleSetting, setModuleSetting } from '../core/registry';
import type { ModuleContext, PfdModule, SettingDef } from '../core/types';
import { t } from '../i18n';
import { getPlatform } from '../platform';
import {
  ACCENTS,
  BASE_CSS,
  DARK_EXTRA_CSS,
  backdropCss,
  isDarkPalette,
  pageSheets,
  paletteVars,
  PRESETS,
  sheetSignature,
  themeSheetRules,
  themeSheets,
  userCss,
  type BackdropKind,
  type MapOptions,
  type PaletteBase,
} from '../services/siteTheme';
import { button, toast } from '../ui/kit';
import { el } from '../utils/dom';
import { applyKitTheme } from './basic';
import { setSitePalette } from '../ui/kitPalette';
import { dropEarlyTheme, EARLY_MAX_CHARS, loadEarlyRules, saveEarlyRules, saveEarlyTheme } from '../services/earlyTheme';
import { installedPreload, preloadOptionLabel, PRELOAD_STYLE_REVISION, PRELOAD_STYLE_URL, STYLUS_URL } from '../services/preloadStyle';
import { badge } from '../ui/kit';
import { backdropSample, colorDot, glyph, paletteSwatch, previewBlock, sitePreview } from '../ui/previews';
import type { Backdrop } from '../services/siteTheme';

/**
 * Site theme: recolours fanbox.cc (dark and light palettes, accent colour, backdrop gradients,
 * patterns or a picture, extra CSS) and exports the result as a UserCSS file for Stylus.
 */

const ID = 'site.theme';
const STYLE_ID = 'pfd-site-theme';
const IMAGE_KEY = 'pfd.themeImage';
const FILE_PREFIX = 'file:';

const get = <T>(key: string) => getModuleSetting(ID, key) as T;

let styleEl: HTMLStyleElement | null = null;
let customEl: HTMLStyleElement | null = null;
let cache = new WeakMap<CSSRule, string>();
let cacheKey = '';
let signature = '';
let imageData = '';
const darkQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

// Every theme rule seen so far, in this visit and earlier ones (kept with the early copy). Fanbox loads
// the styles of its parts lazily, as they render; with the rules of earlier visits on the page from the
// start, a part that comes in late is already themed. The rules use the palette's variables, so they
// hold for any palette with the same brightness and accent choice (the key).
let known = new Set<string>();
let ruleList: string[] = [];
let ruleKey = '';

function palette(): PaletteBase {
  const preset = get<string>('preset');
  const found = PRESETS.find((p) => p.id === preset);
  const base: PaletteBase = found
    ? { bg: found.bg, surface: found.surface, text: found.text, accent: found.accent }
    : { bg: get('customBg'), surface: get('customSurface'), text: get('customText'), accent: '#0096fa' };
  const accent = get<string>('accent');
  if (accent === 'custom') base.accent = get<string>('accentColor') || base.accent;
  else if (ACCENTS[accent]) base.accent = ACCENTS[accent]!;
  return base;
}

function backdropImage(): string {
  const value = get<string>('backdropImage');
  return value.startsWith(FILE_PREFIX) ? imageData : value;
}

function active(): boolean {
  return get<string>('when') !== 'system' || !!darkQuery?.matches;
}

function mapOptions(): MapOptions {
  return { dark: isDarkPalette(palette()), accent: get<string>('accent') !== 'keep' };
}

function useKey(opts: MapOptions): string {
  const key = `${opts.dark}|${opts.accent}`;
  if (key !== cacheKey) {
    cache = new WeakMap();
    cacheKey = key;
  }
  return key;
}

/** Palette variables, base rules and the backdrop: everything but the remapped page rules. */
function themeHead(withBackdrop = true): string {
  const base = palette();
  const kind = get<BackdropKind>('backdrop');
  const backdrop = backdropCss({ kind, image: backdropImage(), blur: get('backdropBlur'), dim: get('backdropDim') });
  return [
    paletteVars(base, { backdrop: !!backdrop, surfaceOpacity: get('surfaceOpacity') }),
    BASE_CSS,
    isDarkPalette(base) ? DARK_EXTRA_CSS : '',
    withBackdrop ? backdrop : '',
  ].join('\n');
}

/** The whole theme as CSS, from the rules on this page only (the export and the copy button). */
export function buildThemeCss(useCache = true): string {
  const opts = mapOptions();
  useKey(opts);
  return [themeHead(), themeSheets(pageSheets(document), opts, useCache ? cache : undefined), get<string>('customCss')].join('\n');
}

/** Adds the rules of this page that are new; returns the ones added. */
function collectRules(): string[] {
  const opts = mapOptions();
  const key = useKey(opts);
  if (key !== ruleKey) {
    // Another brightness or accent choice: the rules seen so far are kept only if they were made for it
    const seed = loadEarlyRules(key);
    ruleList = seed;
    known = new Set(seed);
    ruleKey = key;
  }
  const sheets = pageSheets(document);
  signature = sheetSignature(sheets);
  const added: string[] = [];
  for (const rule of themeSheetRules(sheets, opts, cache)) {
    if (known.has(rule)) continue;
    known.add(rule);
    ruleList.push(rule);
    added.push(rule);
  }
  return added;
}

function ensureStyles(): void {
  const parent = document.head ?? document.documentElement;
  if (!styleEl || !styleEl.isConnected) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.dataset.pfd = '';
    parent.append(styleEl);
  }
  if (!customEl || !customEl.isConnected) {
    customEl = document.createElement('style');
    customEl.id = `${STYLE_ID}-custom`;
    customEl.dataset.pfd = '';
  }
  // The user's CSS stays after the theme, also when rules are added later
  styleEl.after(customEl);
}

function apply(): void {
  if (!active()) {
    remove();
    return;
  }
  ensureStyles();
  collectRules();
  styleEl!.textContent = `${themeHead()}\n${ruleList.join('')}`;
  customEl!.textContent = get<string>('customCss');
  dropEarlyTheme();
  cacheEarly();
  const base = palette();
  document.documentElement.dataset.pfdSiteTheme = isDarkPalette(base) ? 'dark' : 'light';
  setSitePalette(base);
  applyKitTheme();
}

/**
 * New rules on the page (Fanbox renders a part and inserts its styles): theme just those, appended to
 * the sheet, without rebuilding it. Called from a MutationObserver, which runs before the frame is
 * drawn, so a part that just came in shows themed from its first frame.
 */
function rescan(): void {
  if (!styleEl?.isConnected) return;
  if (sheetSignature(pageSheets(document)) === signature) return;
  const added = collectRules();
  if (!added.length) return;
  const sheet = styleEl.sheet;
  if (!sheet) return apply();
  for (const rule of added) {
    try {
      sheet.insertRule(rule, sheet.cssRules.length);
    } catch {
      // A rule the parser refuses on its own: rebuild the whole sheet instead
      return apply();
    }
  }
  cacheEarly();
}

let cacheTimer = 0;

/** Keeps the theme for the next page load (src/services/earlyTheme.ts); not on every colour drag. */
function cacheEarly(): void {
  clearTimeout(cacheTimer);
  cacheTimer = window.setTimeout(() => {
    let head = themeHead();
    const custom = get<string>('customCss');
    // A picked picture can be megabytes: cache the theme without the backdrop then
    if (head.length > EARLY_MAX_CHARS / 4) head = themeHead(false);
    // The oldest rules go first when the cache would be too big
    let rules = ruleList;
    let size = rules.reduce((n, r) => n + r.length, head.length + custom.length);
    let drop = 0;
    while (size > EARLY_MAX_CHARS && drop < rules.length) size -= rules[drop++]!.length;
    if (drop) rules = rules.slice(drop);
    saveEarlyRules(ruleKey, rules);
    const css = `${head}\n${rules.join('')}\n${custom}`;
    // "When the system is dark": the cached copy keeps the condition
    saveEarlyTheme(get<string>('when') === 'system' ? `@media (prefers-color-scheme: dark){${css}}` : css);
  }, 600);
}

function remove(): void {
  dropEarlyTheme();
  styleEl?.remove();
  customEl?.remove();
  styleEl = customEl = null;
  delete document.documentElement.dataset.pfdSiteTheme;
  setSitePalette(null);
  applyKitTheme();
}

// ---- settings extras -----------------------------------------------------------------------

/** Downscales a picked picture so it fits comfortably in storage. */
async function readPicture(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

function pickPicture(rerender: () => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      imageData = await readPicture(file);
      await getPlatform().storage.set(IMAGE_KEY, imageData);
      setModuleSetting(ID, 'backdropImage', FILE_PREFIX + file.name);
      if (getModuleSetting(ID, 'backdrop') !== 'image') setModuleSetting(ID, 'backdrop', 'image');
      rerender();
    } catch (error) {
      toast({ title: t('theme.pictureFailed'), description: String((error as Error)?.message ?? error), variant: 'destructive' });
    }
  });
  input.click();
}

function exportStylus(): void {
  const preset = get<string>('preset');
  const name = PRESETS.find((p) => p.id === preset)?.label ?? 'Custom';
  const now = new Date();
  const version = `1.${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}.${now.getHours() * 60 + now.getMinutes()}`;
  const blob = new Blob([userCss(buildThemeCss(false), name, version)], { type: 'text/css' });
  void getPlatform()
    .download({ blob, filename: `fanbox-theme-${preset}.user.css`, conflict: 'uniquify' })
    .then((result) => toast({ title: result.ok ? t('theme.exported') : t('theme.exportFailed'), variant: result.ok ? 'success' : 'destructive' }));
}

async function copyCss(): Promise<void> {
  try {
    await navigator.clipboard.writeText(buildThemeCss(false));
    toast({ title: t('theme.copied'), variant: 'success' });
  } catch {
    toast({ title: t('theme.copyFailed'), variant: 'destructive' });
  }
}

function currentBackdrop(kind = get<string>('backdrop')): Backdrop {
  return { kind: kind as BackdropKind, image: backdropImage(), blur: get<number>('backdropBlur'), dim: get<number>('backdropDim') };
}

/** Status of the preload userstyle: installed, outdated, another palette, or an install button. */
function preloadBlock(): HTMLElement {
  const status = el('div', { className: 'pfd-set__control pfd-row pfd-row--wrap' });
  const note = el('div', { className: 'pfd-preload-steps' });
  const render = () => {
    const { revision, palette: picked } = installedPreload();
    const preset = get<string>('preset');
    // The palette by the name Stylus shows in the style's options
    const inStylus = (id: string) => preloadOptionLabel(id);
    const install = (label: string, icon: 'download' | 'refresh-cw') =>
      button({ icon, variant: 'secondary', size: 'sm', label, href: PRELOAD_STYLE_URL, target: '_blank' });
    const lines = (...texts: string[]) => note.replaceChildren(...texts.map((text) => el('p', {}, [text])));
    const steps = (...texts: string[]) => note.replaceChildren(el('ol', {}, texts.map((text) => el('li', {}, [text]))));
    const pickStep = preset === 'custom' ? t('preload.stepCustom') : preset === 'dark' ? t('preload.stepDefault') : t('preload.stepPalette', { palette: inStylus(preset) });
    if (!revision) {
      status.replaceChildren(
        install(t('preload.install'), 'download'),
        button({ icon: 'external-link', variant: 'ghost', size: 'sm', label: t('preload.getStylus'), href: STYLUS_URL, target: '_blank' }),
      );
      steps(t('preload.stepStylus'), t('preload.stepInstall'), pickStep);
    } else if (revision < PRELOAD_STYLE_REVISION) {
      status.replaceChildren(badge({ text: t('preload.outdated'), icon: 'triangle-alert', variant: 'outline' }), install(t('preload.update'), 'refresh-cw'));
      lines(t('preload.outdatedHint'));
    } else if (picked && picked !== preset) {
      status.replaceChildren(badge({ text: t('preload.mismatch'), icon: 'triangle-alert', variant: 'outline' }));
      lines(t('preload.mismatchHint', { style: inStylus(picked), theme: inStylus(preset) }));
    } else {
      status.replaceChildren(badge({ text: t('preload.installed'), icon: 'check', variant: 'secondary' }));
      lines(t('preload.installedHint'));
    }
  };
  render();
  // Re-checked when the user comes back from the style manager's install page
  const recheck = () => {
    if (!status.isConnected) {
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    } else if (document.visibilityState === 'visible') render();
  };
  window.addEventListener('focus', recheck);
  document.addEventListener('visibilitychange', recheck);
  return el('div', { className: 'pfd-set pfd-set--stack' }, [
    el('div', { className: 'pfd-set__label' }, [t('preload.title')]),
    el('div', { className: 'pfd-set__hint' }, [t('preload.description')]),
    status,
    note,
  ]);
}

function settingsExtra(rerender: () => void): HTMLElement {
  const buttons = [
    button({ icon: 'image', variant: 'outline', size: 'sm', label: t('theme.pickPicture'), onClick: () => pickPicture(rerender) }),
    button({ icon: 'download', variant: 'outline', size: 'sm', label: t('theme.exportStylus'), onClick: exportStylus }),
    button({ icon: 'copy', variant: 'outline', size: 'sm', label: t('theme.copyCss'), onClick: () => void copyCss() }),
  ];
  return el('div', {}, [
    previewBlock(sitePreview(palette(), currentBackdrop(), get<number>('surfaceOpacity'))),
    el('div', { className: 'pfd-set pfd-set--stack' }, [
      el('div', { className: 'pfd-set__control pfd-row pfd-row--wrap' }, buttons),
      el('div', { className: 'pfd-set__hint' }, [t('theme.stylusHint')]),
    ]),
    // The extension paints the theme before the page is drawn; userscript managers may be a moment late
    getPlatform().kind === 'extension' ? null : preloadBlock(),
  ]);
}

// ---- module --------------------------------------------------------------------------------

const opt = (value: string, label: string) => ({ value, label });

const SETTINGS: SettingDef[] = [
  {
    key: 'preset',
    type: 'select',
    default: 'dark',
    label: 'Palette',
    optionPreview: (v) => {
      const p = PRESETS.find((x) => x.id === v);
      return paletteSwatch(p ?? { bg: get('customBg'), surface: get('customSurface'), accent: palette().accent });
    },
    options: [...PRESETS.map((p) => opt(p.id, p.label)), opt('custom', 'Custom colours')],
  },
  {
    key: 'when',
    type: 'select',
    default: 'always',
    label: 'When',
    optionHints: {
      always: 'Fanbox is themed day and night.',
      system: 'Themed only while the system is in dark mode; in light mode Fanbox looks as usual.',
    },
    options: [opt('always', 'Always'), opt('system', 'When the system is dark')],
  },
  { key: 'customBg', type: 'color', default: '#141418', label: 'Page background', visibleIf: (g) => g('preset') === 'custom' },
  { key: 'customSurface', type: 'color', default: '#1e1e24', label: 'Cards', visibleIf: (g) => g('preset') === 'custom' },
  { key: 'customText', type: 'color', default: '#e8e8ec', label: 'Text', visibleIf: (g) => g('preset') === 'custom' },
  {
    key: 'accent',
    type: 'select',
    default: 'palette',
    label: 'Accent colour',
    hint: 'Replaces Fanbox blue on buttons and links.',
    optionPreview: (v) => {
      if (v === 'palette') return colorDot(PRESETS.find((x) => x.id === get<string>('preset'))?.accent ?? ACCENTS.fanbox);
      if (v === 'keep') return colorDot(ACCENTS.fanbox);
      if (v === 'custom') return colorDot(get<string>('accentColor'));
      return ACCENTS[v] ? colorDot(ACCENTS[v]) : glyph('?');
    },
    options: [
      opt('palette', 'From the palette'),
      opt('keep', 'Keep Fanbox blue'),
      ...Object.keys(ACCENTS)
        .filter((k) => k !== 'fanbox')
        .map((k) => opt(k, k[0]!.toUpperCase() + k.slice(1))),
      opt('custom', 'Custom'),
    ],
  },
  { key: 'accentColor', type: 'color', default: '#ff6f91', label: 'Custom accent', visibleIf: (g) => g('accent') === 'custom' },
  {
    key: 'backdrop',
    type: 'select',
    default: 'none',
    label: 'Backdrop',
    optionPreview: (v) => backdropSample(palette(), currentBackdrop(v)),
    options: [
      opt('none', 'None'),
      opt('aurora', 'Aurora'),
      opt('nebula', 'Nebula'),
      opt('sunset', 'Sunset'),
      opt('ocean', 'Ocean'),
      opt('dots', 'Dots'),
      opt('grid', 'Grid'),
      opt('image', 'Picture'),
    ],
  },
  {
    key: 'backdropImage',
    type: 'text',
    default: '',
    label: 'Picture URL',
    placeholder: 'https://…',
    hint: 'A link to a picture, or pick a file below.',
    visibleIf: (g) => g('backdrop') === 'image',
  },
  { key: 'backdropDim', type: 'number', default: 55, min: 0, max: 90, step: 5, unit: '%', label: 'Dim the picture', visibleIf: (g) => g('backdrop') === 'image' },
  { key: 'backdropBlur', type: 'number', default: 0, min: 0, max: 40, unit: 'px', label: 'Blur the picture', visibleIf: (g) => g('backdrop') === 'image' },
  {
    key: 'surfaceOpacity',
    type: 'number',
    default: 88,
    min: 30,
    max: 100,
    step: 2,
    unit: '%',
    label: 'Card opacity over the backdrop',
    visibleIf: (g) => g('backdrop') !== 'none',
  },
  {
    key: 'customCss',
    type: 'code',
    default: '',
    label: 'Extra CSS',
    hint: 'Added after the theme. Palette variables: --pfd-t-bg, --pfd-t-surface, --pfd-t-text, --pfd-t-muted, --pfd-t-border, --pfd-t-accent.',
    placeholder: '/* e.g. */ article { font-size: 16px; }',
  },
];

export const siteThemeModule: PfdModule = {
  id: ID,
  name: 'Site theme',
  description: 'Recolours Fanbox: dark and light palettes, accent colour, backdrops, extra CSS. Exports to Stylus.',
  group: 'interface',
  section: 'interface',
  pages: 'any',
  defaultEnabled: false,
  settings: SETTINGS,
  settingsExtra,
  setup() {
    void getPlatform()
      .storage.get<string>(IMAGE_KEY)
      .then((data) => {
        imageData = data ?? '';
        if (imageData && styleEl && get<string>('backdropImage').startsWith(FILE_PREFIX)) apply();
      });
  },
  mount(ctx: ModuleContext) {
    apply();
    for (const s of SETTINGS) ctx.onCleanup(ctx.settings.onChange(s.key, () => apply()));
    const onScheme = () => apply();
    darkQuery?.addEventListener('change', onScheme);
    document.addEventListener('visibilitychange', rescan);
    // Parts Fanbox renders later bring their styles: theme them before they are drawn
    const observer = new MutationObserver(rescan);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    ctx.onCleanup(() => observer.disconnect());
    ctx.onCleanup(() => {
      darkQuery?.removeEventListener('change', onScheme);
      document.removeEventListener('visibilitychange', rescan);
      remove();
      // The theme is off: the next load starts plain
      clearTimeout(cacheTimer);
      saveEarlyTheme(null);
    });
  },
  update() {
    rescan();
  },
};
