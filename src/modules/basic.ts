import { getModuleSetting, isModuleEnabled, setModuleSetting } from '../core/registry';
import { readRaw, writeRaw } from '../core/settings';
import type { PfdModule, SettingValue } from '../core/types';
import { LANG_SETTING, LANGUAGES, reloadLanguage } from '../i18n';
import { FILE_TYPE_NAMES } from '../services/filters';
import { DEFAULT_FILE_TEMPLATE, DEFAULT_IMAGE_TEMPLATE } from '../services/naming';
import { loadHistory } from '../services/history';
import { dailyHistory, loadLimits } from '../services/limits';
import { formatBytes, t } from '../i18n';
import { el } from '../utils/dom';
import { setKitTheme, type KitTheme } from '../ui/kit';
import { setMotionPreference } from '../ui/motion';
import { mountUi, refreshPanel } from '../ui/panel';

/** Modules that are mostly settings read elsewhere (jobs.ts builds a task from them). */

function applyTheme(value: SettingValue): void {
  const theme = value === 'light' || value === 'dark' ? value : null;
  // "Like the system" follows the site theme when one is on
  const site = document.documentElement.dataset.pfdSiteTheme;
  const dark = theme ? theme === 'dark' : site ? site === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  setKitTheme((dark ? 'dark' : 'light') as KitTheme);
}

/** Re-applies the panel theme (the site theme module calls it when it switches). */
export function applyKitTheme(): void {
  applyTheme(getModuleSetting('core', 'theme'));
}

export const coreModule: PfdModule = {
  id: 'core',
  name: 'General',
  description: 'Language, look and placement of the download button.',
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
    {
      key: 'theme',
      type: 'select',
      default: 'auto',
      label: 'Theme',
      options: [
        { value: 'auto', label: 'Like the system' },
        { value: 'light', label: 'Light' },
        { value: 'dark', label: 'Dark' },
      ],
    },
    {
      key: 'motion',
      type: 'select',
      default: 'auto',
      label: 'Animations',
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
      options: [
        { value: 'right', label: 'Bottom right' },
        { value: 'left', label: 'Bottom left' },
      ],
    },
    { key: 'showAdvanced', type: 'boolean', default: false, label: 'Show advanced settings' },
  ],
  setup(ctx) {
    void LANG_SETTING; // the language lives at mod.core.lang, read by i18n before modules start
    applyTheme(ctx.settings.get('theme'));
    setMotionPreference(ctx.settings.get<'auto' | 'on' | 'off'>('motion'));
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(ctx.settings.get('theme')));
    ctx.settings.onChange('theme', applyTheme);
    ctx.settings.onChange('motion', (v) => setMotionPreference(v as 'auto' | 'on' | 'off'));
    ctx.settings.onChange('lang', () => reloadLanguage());
    ctx.settings.onChange('dockSide', () => refreshPanel());
    mountUi();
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
    { key: 'imageTemplate', type: 'text', default: DEFAULT_IMAGE_TEMPLATE, label: 'Images', placeholder: DEFAULT_IMAGE_TEMPLATE },
    { key: 'fileTemplate', type: 'text', default: DEFAULT_FILE_TEMPLATE, label: 'Other files', placeholder: DEFAULT_FILE_TEMPLATE },
    { key: 'dateFormat', type: 'text', default: 'YYYY-MM-DD', label: 'Date format', hint: 'YYYY MM DD hh mm ss' },
    { key: 'zeroPadding', type: 'boolean', default: false, label: 'Pad numbers with zeros' },
    { key: 'zeroPaddingLength', type: 'number', default: 3, min: 2, max: 9, label: 'Digits', visibleIf: (get) => get('zeroPadding') === true },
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
