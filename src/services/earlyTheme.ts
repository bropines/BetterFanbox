// Paints the site theme before anything else runs. The script starts at document start (extension:
// guaranteed before the page is drawn; userscript managers: almost always), but its settings load
// asynchronously and the theme needs the page's style sheets. So the theme keeps its last CSS in the
// site's localStorage, which can be read synchronously, and boot() puts it on the page first thing.
// The real theme replaces it once it mounts; with the theme off the cache is gone.
const KEY = 'pfd.earlyTheme';
const RULES_KEY = 'pfd.earlyRules';
export const EARLY_STYLE_ID = 'pfd-site-theme-early';
/** Bigger themes (a picked backdrop picture) are cached without the picture. */
export const EARLY_MAX_CHARS = 800_000;

/** The CSS to cache, or null to forget it. */
export function saveEarlyTheme(css: string | null): void {
  try {
    if (css && css.length <= EARLY_MAX_CHARS) localStorage.setItem(KEY, css);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage full or blocked: no early paint, the theme still comes with the script
  }
}

/** Puts the cached theme on the page; safe to call before <head> exists. */
export function paintEarlyTheme(): void {
  try {
    const css = localStorage.getItem(KEY);
    if (!css || document.getElementById(EARLY_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = EARLY_STYLE_ID;
    style.setAttribute('data-pfd', '');
    style.textContent = css;
    (document.head ?? document.documentElement).append(style);
  } catch {
    // No storage access: nothing to paint early
  }
}

export function dropEarlyTheme(): void {
  document.getElementById(EARLY_STYLE_ID)?.remove();
}

/** The theme rules seen on earlier visits, for a brightness and accent choice ("true|true"). */
export function loadEarlyRules(key: string): string[] {
  try {
    const data = JSON.parse(localStorage.getItem(RULES_KEY) ?? 'null') as { key?: string; rules?: unknown } | null;
    return data?.key === key && Array.isArray(data.rules) ? data.rules.filter((r): r is string => typeof r === 'string') : [];
  } catch {
    return [];
  }
}

export function saveEarlyRules(key: string, rules: string[] | null): void {
  try {
    if (rules) localStorage.setItem(RULES_KEY, JSON.stringify({ key, rules }));
    else localStorage.removeItem(RULES_KEY);
  } catch {
    // Storage full or blocked: the next visit starts with this page's rules only
  }
}
