// The optional "no flash on load" userstyle (extras/pfd-preload.user.css).
//
// Userscript managers inject the script late (it runs at document-idle, after the page is painted),
// while style managers (Stylus, AdGuard) apply styles from the first frame. So a light Fanbox shows
// before the site theme turns it dark. The style paints the page in the theme's palette from the start
// and, if wanted, keeps the content hidden until the script marks <html data-pfd-ready> (2 s at most,
// so a switched-off or broken script never leaves the page blank).
//
// There is no API to install a style: opening a *.user.css URL is enough, the style manager shows its
// own install page (and its update page for a newer version). The style reports itself through CSS
// variables on <html>: --pfd-preload (its revision) and --pfd-preload-palette (the palette picked in
// its options), which is how the script tells installed, outdated and mismatched copies apart.
import { PRESETS, isDarkPalette, type PaletteBase } from './siteTheme';

/** Raise when the generated style changes, so style managers offer the update. */
export const PRELOAD_STYLE_REVISION = 2;
export const PRELOAD_STYLE_URL = 'https://raw.githubusercontent.com/bropines/BetterFanbox/complex-rework/extras/pfd-preload.user.css';
export const STYLUS_URL = 'https://github.com/openstyles/stylus#readme';
/** Set on <html> once the script has applied (or decided against) the site theme. */
export const READY_ATTR = 'data-pfd-ready';
/** The longest the page stays hidden when the script never comes. */
const REVEAL_AFTER = '2s';

export interface PreloadState {
  /** 0 when the style is not active on this page. */
  revision: number;
  /** Palette picked in the style's options: a preset id or "custom"; '' when unknown. */
  palette: string;
}

export function installedPreload(doc: Document = document): PreloadState {
  const css = getComputedStyle(doc.documentElement);
  const revision = Number(css.getPropertyValue('--pfd-preload').trim());
  return {
    revision: Number.isFinite(revision) && revision > 0 ? revision : 0,
    palette: css.getPropertyValue('--pfd-preload-palette').trim().replace(/^["']|["']$/g, ''),
  };
}

const CUSTOM_LABEL = 'Custom colours';

/** How a palette is called in the style's options in Stylus (they are in English). */
export function preloadOptionLabel(id: string): string {
  return id === 'custom' ? CUSTOM_LABEL : (PRESETS.find((p) => p.id === id)?.label ?? id);
}

/** The declarations one palette option puts on <html>. */
function paletteDeclarations(id: string, p: PaletteBase): string {
  return `--pfd-preload-palette:${id};--pfd-pre-bg:${p.bg};--pfd-pre-surface:${p.surface};--pfd-pre-text:${p.text};color-scheme:${isDarkPalette(p) ? 'dark' : 'light'}`;
}

/** The userstyle file. */
export function preloadUserCss(): string {
  const fallback = PRESETS[0]!;
  const options = [
    ...PRESETS.map((p, i) => [`${p.label}${i === 0 ? '*' : ''}`, paletteDeclarations(p.id, p)]),
    [CUSTOM_LABEL, '--pfd-preload-palette:custom'],
  ];
  const select = `{\n${options.map(([label, value]) => `  ${JSON.stringify(label)}: ${JSON.stringify(value)}`).join(',\n')}\n}`;
  const pending = `html:not([${READY_ATTR}])`;
  return `/* ==UserStyle==
@name         BetterFanbox: no flash on load
@namespace    github.com/bropines/BetterFanbox
@version      ${PRELOAD_STYLE_REVISION}.0.0
@homepageURL  https://github.com/bropines/BetterFanbox
@updateURL    ${PRELOAD_STYLE_URL}
@description  Removes the white flash while Fanbox loads, before BetterFanbox turns its theme on. In the options (gear icon) pick the same palette as in BetterFanbox.
@author       bropines
@license      GPL-3.0-or-later
@preprocessor uso
@var select   palette "Palette: the same as in BetterFanbox" ${select}
@var select   when "Works" {"Always*": "all", "Only when the system is dark": "(prefers-color-scheme: dark)"}
@var checkbox cloak "Hide the page while it loads (2 s at most)" 1
@var color    customBg "Custom colours: background" ${fallback.bg}
@var color    customSurface "Custom colours: cards" ${fallback.surface}
@var color    customText "Custom colours: text" ${fallback.text}
==/UserStyle== */

/* Generated from src/services/preloadStyle.ts (npm run preload-style): edit that, not this file. */
@-moz-document domain("fanbox.cc") {
  /* Lets the userscript see that this style is installed, which version and which palette */
  html { --pfd-preload: ${PRELOAD_STYLE_REVISION}; }

  @media /*[[when]]*/ {
    html { /*[[palette]]*/; }

    /* Until the script marks <html data-pfd-ready>: the page colours of the theme */
    ${pending} { background-color: var(--pfd-pre-bg, /*[[customBg]]*/) !important; }
    ${pending} body { background-color: transparent !important; color: var(--pfd-pre-text, /*[[customText]]*/) !important; }

    /* The content waits for the theme, so the light layout never shows; it is revealed anyway after
       ${REVEAL_AFTER}. The keyframes name is the style's own: a style and a script of different versions meet
       on one page. */
    ${pending} body > * { opacity: calc(1 - /*[[cloak]]*/); animation: pfd-preload-reveal 0s linear ${REVEAL_AFTER} forwards; }
    @keyframes pfd-preload-reveal { to { opacity: 1; } }
  }
}
`;
}
