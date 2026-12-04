import { getModuleSetting, isModuleEnabled, setModuleSetting } from '../core/registry';
import { readRaw, writeRaw } from '../core/settings';
import type { PfdModule } from '../core/types';
import { LANG_SETTING, LANGUAGES, reloadLanguage } from '../i18n';
import { FILE_TYPE_NAMES } from '../services/filters';
import { DEFAULT_FILE_TEMPLATE, DEFAULT_IMAGE_TEMPLATE } from '../services/naming';
import { loadHistory } from '../services/history';
import { dailyHistory, loadLimits } from '../services/limits';
import { formatBytes, t } from '../i18n';
import { el } from '../utils/dom';
import { getKitRoot, setKitTheme, type KitTheme } from '../ui/kit';
import { accentTokens, getSitePalette, paletteTokens, readableOn } from '../ui/kitPalette';
import { ACCENTS, isDarkPalette, PRESETS, type PaletteBase } from '../services/siteTheme';

const ACCENT_LABELS: Record<string, string> = {
  fanbox: 'Fanbox blue',
  blue: 'Blue',
  cyan: 'Cyan',
  green: 'Green',
  yellow: 'Yellow',
  orange: 'Orange',
  red: 'Red',
  pink: 'Pink',
  violet: 'Violet',
};
import { setMotionPreference } from '../ui/motion';
import { colorDot, cornerOfScreen, cornerSample, dockSample, glyph, panelPreview, paletteSwatch, previewBlock, splitSwatch } from '../ui/previews';
import { mountUi, refreshPanel } from '../ui/panel';

/** Modules that are mostly settings read elsewhere (jobs.ts builds a task from them). */

const DOCK_SIZES: Record<string, number> = { small: 42, medium: 52, large: 64 };
const RADII: Record<string, string> = { square: '0.25rem', default: '0.5rem', round: '0.9rem' };
let appliedVars: string[] = [];

/**
 * Panel look: light or dark, a palette (one of the site theme presets, or the site theme itself),
 * accent, corners, and the dock button's colour and size. Palettes go on the kit host as inline
 * variables, which win over the built-in light and dark tokens.
 */
function themePalette(theme: string | undefined): PaletteBase | null {
  if (theme === 'site') return getSitePalette();
  return theme?.startsWith('preset.') ? (PRESETS.find((p) => `preset.${p.id}` === theme) ?? null) : null;
}

/** The accent the panel uses, or undefined for the theme's own. */
function lookAccent(): string | undefined {
  const key = getModuleSetting<string>(LOOK, 'accent');
  return key === 'site' ? getSitePalette()?.accent : ACCENTS[key];
}

/** Colour of the download button for a choice; null: the panel's main colour. */
function dockColorFor(choice: string): string | null {
  if (choice === 'custom') return getModuleSetting<string>(LOOK, 'dockCustom');
  if (choice === 'fanbox') return ACCENTS.fanbox!;
  if (choice === 'accent') return lookAccent() ?? themePalette(getModuleSetting<string>(LOOK, 'theme'))?.accent ?? getSitePalette()?.accent ?? ACCENTS.fanbox!;
  return null;
}

function applyAppearance(): void {
  const g = <T>(key: string) => getModuleSetting(LOOK, key) as T;
  const theme = g<string>('theme');
  const palette = themePalette(theme);
  // "Like the system" follows the site theme's brightness when one is on
  const site = document.documentElement.dataset.pfdSiteTheme;
  const dark = palette
    ? isDarkPalette(palette)
    : theme === 'light' || theme === 'dark'
      ? theme === 'dark'
      : site
        ? site === 'dark'
        : window.matchMedia('(prefers-color-scheme: dark)').matches;
  setKitTheme((dark ? 'dark' : 'light') as KitTheme);

  const vars: Record<string, string> = palette ? paletteTokens(palette) : {};
  const accent = lookAccent();
  if (accent) Object.assign(vars, accentTokens(accent, vars['--pfd-muted-foreground'] ?? (dark ? '#a1a1aa' : '#71717a')));
  vars['--pfd-radius'] = RADII[g<string>('radius')] ?? RADII.default!;

  const size = DOCK_SIZES[g<string>('dockSize')] ?? DOCK_SIZES.medium!;
  vars['--pfd-dock-size'] = `${size}px`;
  const dockBg = dockColorFor(g<string>('dockColor'));
  if (dockBg) {
    vars['--pfd-dock-bg'] = dockBg;
    vars['--pfd-dock-fg'] = readableOn(dockBg);
  }

  const host = getKitRoot().host as HTMLElement;
  for (const name of appliedVars) if (!(name in vars)) host.style.removeProperty(name);
  for (const [name, value] of Object.entries(vars)) host.style.setProperty(name, value);
  appliedVars = Object.keys(vars);
}

/** Re-applies the panel look (the site theme module calls it when it switches). */
export function applyKitTheme(): void {
  applyAppearance();
}

const LOOK = 'look';
const APPEARANCE_KEYS = ['theme', 'accent', 'radius', 'dockSize', 'dockColor', 'dockCustom'];
/** Settings that lived in the General module before 6.1.2. */
const MOVED_KEYS = [...APPEARANCE_KEYS, 'motion', 'dockSide', 'panelPos'];

function moveOldLookSettings(): void {
  for (const key of MOVED_KEYS) {
    const old = readRaw(`mod.core.${key}`);
    if (old === undefined) continue;
    if (readRaw(`mod.${LOOK}.${key}`) === undefined) writeRaw(`mod.${LOOK}.${key}`, old);
    writeRaw(`mod.core.${key}`, undefined);
  }
}

export const coreModule: PfdModule = {
  id: 'core',
  name: 'General',
  description: 'Language and advanced settings. The look of the panel is under Interface.',
  group: 'core',
  section: 'general',
  pages: 'any',
  locked: true,
  settings: [
    {
      key: 'lang',
      type: 'select',
      default: 'auto',
      label: 'Language',
      options: [{ value: 'auto', label: 'Auto (browser language)' }, ...LANGUAGES.map((l) => ({ value: l.code, label: l.name }))],
    },
    { key: 'showAdvanced', type: 'boolean', default: false, label: 'Show advanced settings' },
  ],
  setup(ctx) {
    void LANG_SETTING; // the language lives at mod.core.lang, read by i18n before modules start
    moveOldLookSettings();
    applyAppearance();
    setMotionPreference(getModuleSetting<'auto' | 'on' | 'off'>(LOOK, 'motion'));
    ctx.settings.onChange('lang', () => reloadLanguage());
    mountUi();
  },
};

/** How the panel and the download button look and where they sit. */
export const lookModule: PfdModule = {
  id: LOOK,
  name: 'Panel and button',
  description: 'Theme, colours and corners of the panel; size, colour and place of the download button.',
  group: 'interface',
  section: 'interface',
  pages: 'any',
  locked: true,
  settings: [
    {
      key: 'theme',
      type: 'select',
      default: 'auto',
      label: 'Panel theme',
      optionPreview: (v) => {
        if (v === 'auto') return splitSwatch('#f4f4f5', '#18181b');
        if (v === 'light') return paletteSwatch({ bg: '#ffffff', surface: '#f4f4f5', accent: '#18181b' });
        if (v === 'dark') return paletteSwatch({ bg: '#09090b', surface: '#27272a', accent: '#fafafa' });
        const p = themePalette(v);
        return p ? paletteSwatch(p) : glyph('—');
      },
      options: [
        { value: 'auto', label: 'Like the system' },
        { value: 'light', label: 'Light' },
        { value: 'dark', label: 'Dark' },
        { value: 'site', label: 'Like the site theme' },
        ...PRESETS.map((p) => ({ value: `preset.${p.id}`, label: p.label })),
      ],
    },
    {
      key: 'accent',
      type: 'select',
      default: 'auto',
      label: 'Accent colour',
      optionPreview: (v) => (v === 'auto' ? glyph('◐') : colorDot(v === 'site' ? getSitePalette()?.accent : ACCENTS[v])),
      options: [
        { value: 'auto', label: 'From the theme' },
        { value: 'site', label: 'Like the site theme' },
        ...Object.keys(ACCENTS).map((id) => ({ value: id, label: ACCENT_LABELS[id] ?? id })),
      ],
    },
    {
      key: 'radius',
      type: 'select',
      default: 'default',
      label: 'Corners',
      optionPreview: (v) => cornerSample(RADII[v] ?? RADII.default!),
      options: [
        { value: 'square', label: 'Sharp' },
        { value: 'default', label: 'Rounded' },
        { value: 'round', label: 'Very round' },
      ],
    },
    {
      key: 'motion',
      type: 'select',
      default: 'auto',
      label: 'Animations',
      optionHints: {
        auto: 'Follows the system "reduce motion" setting.',
        on: 'The panel slides and fades in, the button springs when pressed.',
        off: 'Everything appears at once, without movement.',
      },
      options: [
        { value: 'auto', label: 'Like the system' },
        { value: 'on', label: 'On' },
        { value: 'off', label: 'Off' },
      ],
    },
    {
      key: 'dockSide',
      type: 'select',
      default: 'right',
      label: 'Download button position',
      hint: 'You can also drag the button and the panel. Choosing a corner here puts both back.',
      optionPreview: (v) => cornerOfScreen(v === 'left' ? 'left' : 'right'),
      options: [
        { value: 'right', label: 'Bottom right' },
        { value: 'left', label: 'Bottom left' },
      ],
    },
    {
      key: 'dockSize',
      type: 'select',
      default: 'medium',
      label: 'Download button size',
      optionPreview: (v) => dockSample(DOCK_SIZES[v] ?? 52),
      options: [
        { value: 'small', label: 'Small' },
        { value: 'medium', label: 'Medium' },
        { value: 'large', label: 'Large' },
      ],
    },
    {
      key: 'dockColor',
      type: 'select',
      default: 'theme',
      label: 'Download button colour',
      optionPreview: (v) => {
        const bg = dockColorFor(v);
        return dockSample(52, bg ?? undefined, bg ? readableOn(bg) : undefined);
      },
      options: [
        { value: 'theme', label: 'Like the panel' },
        { value: 'accent', label: 'Accent colour' },
        { value: 'fanbox', label: 'Fanbox blue' },
        { value: 'custom', label: 'Custom' },
      ],
    },
    { key: 'dockCustom', type: 'color', default: '#ff6f91', label: 'Button colour', visibleIf: (get) => get('dockColor') === 'custom' },
    // Where the panel and the button were dragged to, "x,y" in px; empty: the corner
    { key: 'panelPos', type: 'text', default: '', label: 'Panel position', visibleIf: () => false },
    { key: 'dockPos', type: 'text', default: '', label: 'Button position', visibleIf: () => false },
  ],
  settingsExtra: () => previewBlock(panelPreview()),
  setup(ctx) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyAppearance());
    for (const key of APPEARANCE_KEYS) ctx.settings.onChange(key, () => applyAppearance());
    ctx.settings.onChange('motion', (v) => setMotionPreference(v as 'auto' | 'on' | 'off'));
    ctx.settings.onChange('dockSide', () => {
      // A corner chosen here puts the dragged button and panel back
      ctx.settings.set('dockPos', '');
      ctx.settings.set('panelPos', '');
      refreshPanel();
    });
  },
};

const FILE_TYPE_LABELS: Record<string, string> = {
  image: 'Images',
  music: 'Music',
  video: 'Video',
  compressed: 'Archives',
  ps: 'Photoshop files',
  other: 'Other files',
};

export const filtersModule: PfdModule = {
  id: 'filters',
  name: 'Filters',
  description: 'Which posts and files to take. Off: everything.',
  group: 'tools',
  section: 'filters',
  pages: 'any',
  settings: [
    ...FILE_TYPE_NAMES.map((type) => ({ key: `type.${type}`, type: 'boolean' as const, default: true, label: FILE_TYPE_LABELS[type] ?? type })),
    { key: 'free', type: 'boolean', default: true, label: 'Free posts' },
    { key: 'paid', type: 'boolean', default: true, label: 'Paid posts' },
    {
      key: 'feeMode',
      type: 'select',
      default: 'off',
      label: 'Plan price',
      options: [
        { value: 'off', label: 'Any' },
        { value: '>=', label: 'At least' },
        { value: '=', label: 'Exactly' },
        { value: '<=', label: 'At most' },
      ],
    },
    { key: 'fee', type: 'number', default: 500, min: 0, step: 100, unit: 'JPY', label: 'Price', visibleIf: (get) => get('feeMode') !== 'off' },
    { key: 'titleMust', type: 'list', default: [], label: 'Title contains one of', hint: 'One word per line. Empty: any title.' },
    { key: 'titleNot', type: 'list', default: [], label: 'Title contains none of' },
    { key: 'nameMust', type: 'list', default: [], label: 'File name contains one of' },
    { key: 'nameNot', type: 'list', default: [], label: 'File name contains none of' },
  ],
};

/** Which posts of a list a task takes. Set in the panel, above the actions; kept between tasks. */
export const scopeModule: PfdModule = {
  id: 'scope',
  name: 'Crawl range',
  description: 'All posts, a date range, an ID range or the newest posts. Also set in the download panel.',
  group: 'core',
  section: 'filters',
  pages: 'any',
  locked: true,
  settings: [
    {
      key: 'mode',
      type: 'select',
      default: 'all',
      label: 'Take',
      options: [
        { value: 'all', label: 'All posts' },
        { value: 'date', label: 'By date' },
        { value: 'id', label: 'By post ID' },
        { value: 'count', label: 'Newest posts' },
      ],
    },
    { key: 'dateFrom', type: 'date', default: '', label: 'Published from', visibleIf: (get) => get('mode') === 'date' },
    { key: 'dateTo', type: 'date', default: '', label: 'Published until', visibleIf: (get) => get('mode') === 'date' },
    { key: 'idFrom', type: 'number', default: 0, min: 0, label: 'From post ID', visibleIf: (get) => get('mode') === 'id' },
    { key: 'idTo', type: 'number', default: 0, min: 0, label: 'Up to post ID', hint: '0: no bound.', visibleIf: (get) => get('mode') === 'id' },
    {
      key: 'count',
      type: 'number',
      default: 20,
      min: 1,
      max: 10000,
      label: 'How many',
      hint: 'Per creator when downloading followed creators.',
      visibleIf: (get) => get('mode') === 'count',
    },
  ],
  setup() {
    // Before 6.x the date and ID bounds were filters: carry them over once, so no task suddenly takes everything
    const old = (key: string) => readRaw(`mod.filters.${key}`);
    const from = old('dateFrom');
    const to = old('dateTo');
    const idMode = old('idMode');
    const id = Number(old('id') ?? 0);
    if (from === undefined && to === undefined && idMode === undefined) return;
    if (isModuleEnabled('filters')) {
      if (from || to) {
        setModuleSetting('scope', 'mode', 'date');
        setModuleSetting('scope', 'dateFrom', String(from ?? ''));
        setModuleSetting('scope', 'dateTo', String(to ?? ''));
      } else if (idMode === '>' || idMode === '<') {
        setModuleSetting('scope', 'mode', 'id');
        setModuleSetting('scope', idMode === '>' ? 'idFrom' : 'idTo', Math.max(0, idMode === '>' ? id + 1 : id - 1));
      }
    }
    for (const key of ['dateFrom', 'dateTo', 'idMode', 'id']) writeRaw(`mod.filters.${key}`, undefined);
  },
};

export const textModule: PfdModule = {
  id: 'content.text',
  name: 'Save post text',
  description: 'The post body next to its files, as plain text or a standalone HTML page.',
  group: 'content',
  section: 'content',
  pages: 'any',
  defaultEnabled: false,
  settings: [
    {
      key: 'format',
      type: 'select',
      default: 'txt',
      label: 'Format',
      optionHints: {
        txt: 'Only the words: paragraphs as lines, links as plain addresses. Opens anywhere.',
        html: 'A page that opens in the browser and keeps headings, bold text and links.',
      },
      options: [
        { value: 'txt', label: 'Text (.txt)' },
        { value: 'html', label: 'Web page (.html)' },
      ],
    },
  ],
};

export const linksModule: PfdModule = {
  id: 'content.links',
  name: 'Save external links',
  description: 'Links from the post (Google Drive, MEGA, embeds) into a text file.',
  group: 'content',
  section: 'content',
  pages: 'any',
};

export const commentsModule: PfdModule = {
  id: 'content.comments',
  name: 'Save comments',
  description: 'Comments go into the post text file. Costs extra API requests per post.',
  group: 'content',
  section: 'content',
  pages: 'any',
  defaultEnabled: false,
  requires: ['content.text'],
};

export const coverModule: PfdModule = {
  id: 'content.cover',
  name: 'Save cover image',
  description: 'The post cover, also for posts you cannot open.',
  group: 'content',
  section: 'content',
  pages: 'any',
};

export const namingModule: PfdModule = {
  id: 'naming',
  name: 'File names',
  description: 'Templates for paths. "/" makes folders.',
  group: 'core',
  section: 'naming',
  pages: 'any',
  locked: true,
  settings: [
    { key: 'imageTemplate', type: 'template', default: DEFAULT_IMAGE_TEMPLATE, label: 'Images', placeholder: DEFAULT_IMAGE_TEMPLATE },
    { key: 'fileTemplate', type: 'template', default: DEFAULT_FILE_TEMPLATE, label: 'Other files', placeholder: DEFAULT_FILE_TEMPLATE },
    { key: 'dateFormat', type: 'text', default: 'YYYY-MM-DD', label: 'Date format', hint: 'YYYY MM DD hh mm ss' },
    { key: 'zeroPadding', type: 'boolean', default: false, label: 'Pad numbers with zeros' },
    { key: 'zeroPaddingLength', type: 'number', default: 3, min: 2, max: 9, label: 'Digits', visibleIf: (get) => get('zeroPadding') === true },
    {
      key: 'pathLimit',
      type: 'select',
      default: 'auto',
      label: 'Shorten long paths',
      hint: 'Windows cannot save a file whose full path, with C:\\Users\\…\\Downloads\\, is over 260 characters. Long titles are cut with "…" to fit.',
      optionHints: {
        auto: 'Only on Windows. Elsewhere only single names over 255 are cut.',
        always: 'Also on other systems: handy if the files will be copied to Windows.',
        never: 'Paths stay as long as they come out. On Windows such files fail to save.',
      },
      options: [
        { value: 'auto', label: 'On Windows' },
        { value: 'always', label: 'Always' },
        { value: 'never', label: 'Never' },
      ],
    },
    {
      key: 'maxPath',
      type: 'number',
      default: 180,
      min: 60,
      max: 400,
      step: 10,
      unit: 'chars',
      label: 'Longest path',
      hint: 'Counted from the downloads folder. 260 minus the length of that folder\'s own path, with room to spare.',
      visibleIf: (get) => get('pathLimit') !== 'never',
    },
    // Saved template pairs, JSON [image, file] each; edited through the list under the settings
    { key: 'saved', type: 'list', default: [], label: 'Saved templates', visibleIf: () => false },
  ],
};

export const historyModule: PfdModule = {
  id: 'history',
  name: 'Download history',
  description: 'Remembers saved files and posts, to skip them and to fetch only new posts.',
  group: 'tools',
  section: 'history',
  pages: 'any',
  settings: [
    { key: 'dedup', type: 'boolean', default: true, label: 'Skip files that were downloaded before' },
    { key: 'onlyNew', type: 'boolean', default: false, label: 'Only new posts', hint: 'Stops reading a creator at the first post you already have.' },
  ],
  setup() {
    void loadHistory();
  },
};

export const limitsModule: PfdModule = {
  id: 'limits',
  name: 'Daily limit',
  description: 'Pauses downloads after this much in a day, to stay gentle with Fanbox.',
  group: 'tools',
  section: 'download',
  pages: 'any',
  settings: [{ key: 'dailyGiB', type: 'number', default: 10, min: 1, max: 1000, unit: 'GiB', label: 'Limit per day' }],
  settingsExtra: () => {
    // Downloaded per day over the last 30 days
    const list = el('div', { className: 'pfd-days' });
    void dailyHistory().then((rows) => {
      if (!rows.length) {
        list.append(el('div', { className: 'pfd-set__hint' }, [t('limits.noHistory')]));
        return;
      }
      const total = rows.reduce((sum, r) => sum + r.bytes, 0);
      list.append(
        el('div', { className: 'pfd-days__head' }, [t('limits.history', { total: formatBytes(total) })]),
        ...rows.map((r) => el('div', { className: 'pfd-days__row' }, [el('span', {}, [r.date]), el('span', {}, [formatBytes(r.bytes)])])),
      );
    });
    return el('div', { className: 'pfd-set pfd-set--stack' }, [list]);
  },
  setup() {
    void loadLimits();
  },
};
