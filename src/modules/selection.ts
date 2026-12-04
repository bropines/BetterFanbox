import type { PfdModule } from '../core/types';
import { onLanguageChange, t } from '../i18n';
import { defaultMode } from '../app/jobs';
import type { DownloadMode } from '../services/job';
import { button, portal, tooltip } from '../ui/kit';
import { icon } from '../ui/icons';
import { popIn, rollNumber } from '../ui/motion';
import { actionButton } from '../ui/widgets';
import { el } from '../utils/dom';
import { runSource } from './shared';

/**
 * Checkboxes on post cards of creator pages. Click a checkbox (or Ctrl/Cmd+click a card) to select,
 * Shift+click to select the range since the last one. A bar at the bottom downloads the selection.
 */

const POST_HREF = /\/posts\/(\d+)(?:[?#].*)?$/;
const selected = new Set<string>();
let anchor: string | null = null;
let bar: (HTMLElement & { count?: HTMLElement }) | null = null;

function cards(): HTMLAnchorElement[] {
  return [...document.querySelectorAll<HTMLAnchorElement>('a[data-pfd-card]')];
}

function idOf(card: HTMLElement): string {
  return card.dataset.pfdCard ?? '';
}

function paint(card: HTMLAnchorElement): void {
  const on = selected.has(idOf(card));
  card.dataset.pfdSelected = String(on);
  const box = card.querySelector<HTMLElement>(':scope > .pfd-card-check');
  if (box) {
    box.dataset.checked = String(on);
    box.setAttribute('aria-checked', String(on));
  }
}

function refresh(): void {
  for (const card of cards()) paint(card);
  if (selected.size) document.body.dataset.pfdSelecting = '';
  else delete document.body.dataset.pfdSelecting;
  renderBar();
}

function toggle(card: HTMLAnchorElement, range: boolean): void {
  const id = idOf(card);
  if (range && anchor && anchor !== id) {
    const list = cards().map(idOf);
    const a = list.indexOf(anchor);
    const b = list.indexOf(id);
    if (a >= 0 && b >= 0) {
      const on = !selected.has(id);
      for (const x of list.slice(Math.min(a, b), Math.max(a, b) + 1)) {
        if (on) selected.add(x);
        else selected.delete(x);
      }
      anchor = id;
      refresh();
      return;
    }
  }
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  anchor = id;
  refresh();
}

/** Post cards are links to /posts/<id> that contain an image (thumbnails), not text links in posts. */
function decorate(): void {
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href*="/posts/"]:not([data-pfd-card])')) {
    const match = link.getAttribute('href')?.match(POST_HREF);
    if (!match || link.closest('[data-pfd], #pfd-root, article')) continue;
    // Fanbox nests the cover link inside the card link: only the outer one gets a checkbox
    if (link.parentElement?.closest('a[href*="/posts/"]')) continue;
    // A card is a link of some size; tiny "next post" links in the footer are not
    if (link.offsetWidth < 120 || link.offsetHeight < 80) continue;
    link.dataset.pfdCard = match[1]!;
    if (getComputedStyle(link).position === 'static') link.style.position = 'relative';
    const box = el('span', { className: 'pfd-card-check', tabIndex: 0 }, [icon('check')]);
    box.setAttribute('role', 'checkbox');
    box.setAttribute('aria-label', t('select.card'));
    box.dataset.pfd = '';
    const onPick = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      toggle(link, (event as MouseEvent).shiftKey);
    };
    box.addEventListener('click', onPick);
    box.addEventListener('keydown', (event) => {
      if (event.key === ' ' || event.key === 'Enter') onPick(event);
    });
    link.append(box);
    paint(link);
  }
}

/** While something is selected, Ctrl/Shift+click on a card selects instead of opening it. */
function onCardClick(event: MouseEvent): void {
  const card = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[data-pfd-card]');
  if (!card) return;
  const modifier = event.ctrlKey || event.metaKey || event.shiftKey;
  if (!modifier || (!selected.size && !event.ctrlKey && !event.metaKey)) return;
  event.preventDefault();
  event.stopPropagation();
  toggle(card, event.shiftKey);
}

function renderBar(animate = true): void {
  if (!selected.size) {
    bar?.remove();
    bar = null;
    return;
  }
  if (!bar) {
    const count = el('span', { className: 'pfd-selbar__count' });
    const start = async (mode?: DownloadMode) => {
      const ids = [...selected];
      const ok = await runSource({ kind: 'posts', postIds: ids }, t('label.selection', { count: ids.length }), false, mode);
      if (ok) clear();
    };
    const go = actionButton({ label: t('select.download'), icon: defaultMode() === 'zip' ? 'archive' : 'download', onClick: () => start() });
    const other = defaultMode() === 'zip' ? (['files', 'folders', t('action.asFiles')] as const) : (['zip', 'archive', t('action.asZip')] as const);
    const alt = tooltip(button({ icon: other[1], variant: 'ghost', size: 'icon', ariaLabel: other[2], onClick: () => void start(other[0]) }), { text: other[2] });
    const list = tooltip(button({ icon: 'list', variant: 'ghost', size: 'icon', ariaLabel: t('action.collect'), onClick: () => void start('collect') }), {
      text: t('action.collect'),
    });
    const all = actionButton({ label: t('select.all'), icon: 'check', variant: 'outline', onClick: () => selectAll() });
    const cancel = actionButton({ label: t('select.clear'), icon: 'x', variant: 'outline', onClick: () => clear() });
    bar = el('div', { className: 'pfd-selbar' }, [count, all, cancel, alt, list, go]);
    bar.count = count;
    bar.setAttribute('role', 'toolbar');
    portal(bar);
    if (animate) void popIn(bar, 'bottom center');
  }
  if (bar.count) rollNumber(bar.count, t('select.count', { count: selected.size }));
}

function selectAll(): void {
  for (const card of cards()) selected.add(idOf(card));
  refresh();
}

function clear(): void {
  selected.clear();
  anchor = null;
  refresh();
}

export const selectionModule: PfdModule = {
  id: 'download.selection',
  name: 'Select posts',
  description: 'Checkboxes on post cards. Shift+click selects a range, Ctrl+click a single card.',
  group: 'download',
  pages: ['creator', 'posts', 'tag'],
  requires: ['download.creator'],
  mount(ctx) {
    decorate();
    document.addEventListener('click', onCardClick, true);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && selected.size) clear();
    };
    window.addEventListener('keydown', onKey);
    // Hidden tabs have no layout, so cards measure 0x0 there: look again when the tab is shown
    const onVisible = () => !document.hidden && decorate();
    document.addEventListener('visibilitychange', onVisible);
    const offLanguage = onLanguageChange(() => {
      for (const card of cards()) card.querySelector(':scope > .pfd-card-check')?.setAttribute('aria-label', t('select.card'));
      bar?.remove();
      bar = null;
      renderBar(false);
    });
    ctx.onCleanup(() => {
      offLanguage();
      document.removeEventListener('click', onCardClick, true);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('keydown', onKey);
      clear();
      for (const card of cards()) {
        card.querySelector(':scope > .pfd-card-check')?.remove();
        delete card.dataset.pfdCard;
        delete card.dataset.pfdSelected;
      }
    });
  },
  update() {
    decorate();
  },
};
