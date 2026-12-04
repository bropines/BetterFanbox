// Small examples for settings: colour tiles, sizes, corners, and live mock-ups of the panel and of a
// themed Fanbox page. They only draw; the settings list puts them next to the options.
import { t } from '../i18n';
import { backdropLayers, paletteVars, type Backdrop, type PaletteBase } from '../services/siteTheme';
import { el } from '../utils/dom';
import { button, progress } from './kit';
import { kitIcon } from './kit/utils';

/** Three stripes of a palette: page, cards, accent. */
export function paletteSwatch(p: Pick<PaletteBase, 'bg' | 'surface' | 'accent'>): HTMLElement {
  const node = el('span', { className: 'pfd-sw pfd-sw-pal' });
  node.style.background = `linear-gradient(90deg, ${p.bg} 0 42%, ${p.surface} 42% 76%, ${p.accent} 76%)`;
  return node;
}

/** Light and dark halves: "like the system". */
export function splitSwatch(light: string, dark: string): HTMLElement {
  const node = el('span', { className: 'pfd-sw' });
  node.style.background = `linear-gradient(135deg, ${light} 0 50%, ${dark} 50%)`;
  return node;
}

export function colorDot(color: string | null | undefined): HTMLElement {
  const node = el('span', { className: 'pfd-sw-dot' });
  if (color) node.style.background = color;
  else node.classList.add('pfd-sw-dot--none');
  return node;
}

/** A glyph instead of a colour, for options like "from the theme". */
export function glyph(text: string): HTMLElement {
  return el('span', { className: 'pfd-sw-text' }, [text]);
}

/** A square with the given corner radius. */
export function cornerSample(radius: string): HTMLElement {
  const node = el('span', { className: 'pfd-sw-corner' });
  node.style.borderRadius = radius;
  return node;
}

/** The download button at a size (px of the real button), scaled into the tile. */
export function dockSample(size: number, color?: string, fg?: string): HTMLElement {
  const px = Math.round(size * 0.5);
  const node = el('span', { className: 'pfd-sw-dock' }, [kitIcon('download')]);
  node.style.width = node.style.height = `${px}px`;
  if (color) node.style.background = color;
  if (fg) node.style.color = fg;
  return node;
}

/** A tiny screen with the button in a corner. */
export function cornerOfScreen(side: 'left' | 'right'): HTMLElement {
  return el('span', { className: 'pfd-sw-screen' }, [el('span', { className: `pfd-sw-screen__dot pfd-sw-screen__dot--${side}` })]);
}

/** Puts the site theme palette variables (--pfd-t-*) on an element. */
function setThemeVars(node: HTMLElement, base: PaletteBase, opts: { backdrop?: boolean; surfaceOpacity?: number } = {}): void {
  const css = paletteVars(base, opts);
  node.style.cssText += css.slice(css.indexOf('{') + 1, css.lastIndexOf('}'));
}

/** A backdrop tile drawn with the current palette. */
export function backdropSample(base: PaletteBase, b: Backdrop): HTMLElement {
  const node = el('span', { className: 'pfd-sw pfd-sw-backdrop' });
  setThemeVars(node, base);
  const layers = backdropLayers(b);
  // Twice: the page tints are faint, a small tile needs them stronger to show the difference
  node.style.background = layers ? (b.kind === 'image' ? `${layers}, ${base.bg}` : `${layers}, ${layers}, ${base.bg}`) : base.bg;
  if (!layers && b.kind === 'image') node.append(kitIcon('image'));
  return node;
}

/** A mock-up of the panel and the download button, drawn with the panel's live colours. */
export function panelPreview(): HTMLElement {
  const bar = progress({ value: 62, ariaLabel: t('preview.progress') });
  const panel = el('div', { className: 'pfd-lookpv__panel' }, [
    el('div', { className: 'pfd-lookpv__head' }, [el('b', {}, ['BetterFanbox']), kitIcon('x')]),
    el('div', { className: 'pfd-lookpv__line' }, [t('preview.status')]),
    bar,
    el('div', { className: 'pfd-lookpv__actions' }, [
      button({ icon: 'download', size: 'sm', label: t('preview.download') }),
      button({ variant: 'outline', size: 'sm', label: t('preview.list') }),
    ]),
  ]);
  for (const b of panel.querySelectorAll('button')) b.tabIndex = -1;
  const dock = el('span', { className: 'pfd-lookpv__dock' }, [kitIcon('download')]);
  const node = el('div', { className: 'pfd-mock pfd-lookpv' }, [panel, dock]);
  node.setAttribute('aria-hidden', 'true');
  return node;
}

/** A mock-up of a Fanbox page with the site theme: the header, a post card, a button. */
export function sitePreview(base: PaletteBase, b: Backdrop, surfaceOpacity: number): HTMLElement {
  const layers = backdropLayers(b);
  const page = el('div', { className: 'pfd-mock pfd-sitepv' });
  setThemeVars(page, base, { backdrop: !!layers, surfaceOpacity });
  const back = el('div', { className: 'pfd-sitepv__back' });
  back.style.background = layers ? `${layers}, ${base.bg}` : base.bg;
  if (b.kind === 'image' && b.blur) back.style.filter = `blur(${Math.min(40, b.blur) / 3}px)`;
  const line = (w: number, cls = '') => {
    const n = el('span', { className: `pfd-sitepv__line ${cls}` });
    n.style.width = `${w}%`;
    return n;
  };
  page.append(
    back,
    el('div', { className: 'pfd-sitepv__bar' }, [el('span', { className: 'pfd-sitepv__logo' }), line(28), el('span', { className: 'pfd-sitepv__avatar' })]),
    el('div', { className: 'pfd-sitepv__card' }, [
      el('div', { className: 'pfd-sitepv__title' }, [t('preview.postTitle')]),
      el('div', { className: 'pfd-sitepv__meta' }, ['2026-11-27 · 12 ', t('preview.files')]),
      el('div', { className: 'pfd-sitepv__image' }),
      line(92),
      line(76),
      line(54, 'pfd-sitepv__line--muted'),
      el('div', { className: 'pfd-sitepv__actions' }, [
        el('span', { className: 'pfd-sitepv__btn' }, [t('preview.support')]),
        el('span', { className: 'pfd-sitepv__link' }, [t('preview.link')]),
      ]),
    ]),
  );
  page.setAttribute('aria-hidden', 'true');
  return page;
}

/** A captioned block for the end of a module's settings. */
export function previewBlock(content: HTMLElement): HTMLElement {
  return el('div', { className: 'pfd-set pfd-set--stack' }, [el('div', { className: 'pfd-mock__caption' }, [t('preview.title')]), content]);
}
