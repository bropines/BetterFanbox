import { loadSettings, flushSettings } from '../core/settings';
import { startRouter } from '../core/router';
import { keepInHead } from '../core/page';
import { reloadLanguage } from '../i18n';
import { registerAllModules } from '../modules';
import { setPlatform } from '../platform';
import type { Platform } from '../platform/types';
import { flushHistory } from '../services/history';
import { ensureKit } from '../ui/kit';
import { togglePanel } from '../ui/panel';
import { pageStyles } from '../ui/styles';
import { READY_ATTR } from '../services/preloadStyle';
import { dropEarlyTheme, paintEarlyTheme } from '../services/earlyTheme';

/** Shared start-up of the extension content script and the userscript. */
export async function boot(platform: Platform): Promise<void> {
  if ((window as { __pfdBooted?: boolean }).__pfdBooted) return;
  (window as { __pfdBooted?: boolean }).__pfdBooted = true;
  // First thing, synchronously: the last site theme, before the page is drawn
  paintEarlyTheme();
  setPlatform(platform);
  await loadSettings();
  reloadLanguage();
  if (!document.body) await new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
  ensureKit();
  const style = keepInHead(document.createElement('style'));
  style.id = 'pfd-page-styles';
  style.textContent = pageStyles;
  document.head.append(style);
  registerAllModules();
  startRouter();
  // The modules have mounted, the site theme included: the optional preload userstyle steps aside
  document.documentElement.setAttribute(READY_ATTR, '');
  // The theme has replaced the early copy, or is off on this page
  dropEarlyTheme();
  platform.onOpenRequest(() => togglePanel());
  const flush = () => {
    void flushSettings();
    void flushHistory();
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.hidden && flush());
}
