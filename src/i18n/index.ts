// Localization. English (./en.ts) is the source of truth and the fallback for every missing string;
// the other languages are JSON packs in /locales, all bundled (they are small). See src/i18n/README.md.
import ja from '../../locales/ja.json';
import ko from '../../locales/ko.json';
import ru from '../../locales/ru.json';
import zhCN from '../../locales/zh-CN.json';
import zhTW from '../../locales/zh-TW.json';
import { readRaw } from '../core/settings';
import { en, type UiKey } from './en';
import { formatMessage, type MessageParams } from './format';

export type { UiKey } from './en';
export type { MessageParams } from './format';

export interface LocalePack {
  code: string;
  name: string;
  ui: Record<string, string>;
}

export const LANG_SETTING = 'mod.core.lang';

export const PACKS: Record<string, LocalePack> = {
  ru: ru as LocalePack,
  ja: ja as LocalePack,
  ko: ko as LocalePack,
  'zh-CN': zhCN as LocalePack,
  'zh-TW': zhTW as LocalePack,
};

export const LANGUAGES: { code: string; name: string }[] = [
  { code: 'en', name: 'English' },
  ...Object.values(PACKS).map((p) => ({ code: p.code, name: p.name })),
];

let active = 'en';
let pack: LocalePack | null = null;
const listeners = new Set<(code: string) => void>();

/** 'auto' resolves through navigator.languages: zh-TW/zh-HK/zh-Hant → zh-TW, other zh → zh-CN. */
export function resolveLanguage(setting: string): string {
  if (setting !== 'auto' && (setting === 'en' || PACKS[setting])) return setting;
  const wanted = (navigator.languages?.length ? navigator.languages : [navigator.language]).filter(Boolean);
  for (const tag of wanted) {
    const lower = tag.toLowerCase();
    if (lower.startsWith('zh')) return /tw|hk|mo|hant/.test(lower) ? 'zh-TW' : 'zh-CN';
    const base = lower.split('-')[0]!;
    if (base === 'en') return 'en';
    if (PACKS[base]) return base;
  }
  return 'en';
}

export function getLanguage(): string {
  return active;
}

/** Re-reads the language setting; notifies listeners when the language changed. */
export function reloadLanguage(): void {
  const setting = readRaw(LANG_SETTING);
  const next = resolveLanguage(typeof setting === 'string' ? setting : 'auto');
  if (next === active && (next === 'en' || pack)) return;
  active = next;
  pack = PACKS[next] ?? null;
  [...listeners].forEach((fn) => fn(active));
}

export function onLanguageChange(fn: (code: string) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Our interface text. Call it at render time, not at import time. */
export function t(key: UiKey, params?: MessageParams): string {
  const message = pack?.ui[key] || en[key];
  return formatMessage(message, params, active);
}

/** Text whose key is built at runtime (module names, setting labels), with the English fallback. */
export function tx(key: string, fallback: string, params?: MessageParams): string {
  const message = pack?.ui[key] || (en as Record<string, string>)[key] || fallback;
  return formatMessage(message, params, active);
}

/** Number with the language's grouping. */
export function formatNumber(n: number): string {
  return n.toLocaleString(active);
}

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];
export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(unit === 0 || value >= 100 ? 0 : 1)} ${UNITS[unit]}`;
}
