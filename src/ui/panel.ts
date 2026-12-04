import { actionEvents, actionsFor, type PanelAction } from '../app/actions';
import { clearFinishedJob, currentJob, defaultMode, isBusy, jobEvents, retryFailed, saveFailedList } from '../app/jobs';
import { getModuleSetting, isModuleEnabled, setModuleSetting } from '../core/registry';
import { getCurrentPage } from '../core/registry';
import { onPageChange } from '../core/router';
import type { PageInfo } from '../core/types';
import { formatBytes, formatNumber, onLanguageChange, t } from '../i18n';
import type { ActivityItem, DownloadMode, Job } from '../services/job';
import { el } from '../utils/dom';
import type { IconName } from './icons';
import { addKitStyles, button, checkbox, getKitRoot, kitIcon, portal, progress, setProgress, tooltip } from './kit';
import { bump, enterRow, popIn, popOut } from './motion';
import { listedView, scopeBlock } from './crawl';
import { openSettings } from './settings';
import { appStyles } from './styles';
import { actionButton, holdButton, ring, stat, stepProgress } from './widgets';

/**
 * The dock button and the download panel. The panel is not modal: the page stays usable while a
 * task runs. Everything lives in the kit shadow root, so Fanbox's styles never reach it.
 */

let dock: HTMLButtonElement | null = null;
let dockRing: ReturnType<typeof ring> | null = null;
let dockBadge: HTMLElement | null = null;
let dockGear: HTMLButtonElement | null = null;
let panel: HTMLElement | null = null;
let panelOpen = false;
let jobView: JobView | null = null;

function side(): string {
  return getModuleSetting<string>('look', 'dockSide');
}

function pageContext(page: PageInfo): string {
  switch (page.kind) {
    case 'post':
      return t('panel.context.post', { creator: page.creatorId ?? '', id: page.postId ?? '' });
    case 'creator':
    case 'posts':
      return t('panel.context.creator', { creator: page.creatorId ?? '' });
    case 'tag':
      return t('panel.context.tag', { creator: page.creatorId ?? '', tag: page.tag ?? '' });
    case 'home':
      return t('panel.context.home');
    case 'supporting':
      return t('panel.context.supporting');
    case 'following':
      return t('panel.context.following');
    default:
      return t('panel.context.other');
  }
}

// ---- task view -------------------------------------------------------------------------------

class JobView {
  readonly root: HTMLElement;
  private readonly steps = stepProgress([t('job.step.crawl'), t('job.step.download'), t('job.step.done')]);
  private readonly sPosts = stat(t('job.stat.posts'));
  private readonly sFiles = stat(t('job.stat.files'));
  private readonly sSkipped = stat(t('job.stat.skipped'));
  private readonly sFailed = stat(t('job.stat.failed'));
  private readonly bar = progress({ value: null, ariaLabel: t('job.progress') });
  private readonly line = el('div', { className: 'pfd-job__progress-line' });
  private readonly current = el('div', { className: 'pfd-job__current' });
  private readonly banner = el('div', { className: 'pfd-banner', hidden: true });
  private readonly controls = el('div', { className: 'pfd-row' });
  private readonly feed = el('ul', { className: 'pfd-feed', ariaLive: 'polite' });
  private readonly label = el('div', { className: 'pfd-job__label' });
  private readonly listedSlot = el('div', {});
  private frame = 0;
  private waitTimer: ReturnType<typeof setInterval> | null = null;
  private offs: Array<() => void> = [];
  private controlsKey = '';
  private listed: ReturnType<typeof listedView> | null = null;
  private listedSize = -1;

  constructor(readonly job: Job) {
    this.label.textContent = job.label;
    this.root = el('section', { className: 'pfd-job' }, [
      el('div', { className: 'pfd-job__head' }, [this.label]),
      this.steps,
      el('div', { className: 'pfd-stats' }, [this.sPosts, this.sFiles, this.sSkipped, this.sFailed]),
      el('div', {}, [this.bar, this.line]),
      this.current,
      this.banner,
      this.controls,
      this.feed,
    ]);
    this.root.insertBefore(this.listedSlot, this.controls);
    job.activity.slice(-30).forEach((item) => this.addActivity(item, false));
    this.offs.push(
      job.on('change', () => this.schedule()),
      job.on('activity', (item) => this.addActivity(item, true)),
    );
    this.render();
  }

  destroy(): void {
    this.offs.forEach((off) => off());
    if (this.waitTimer) clearInterval(this.waitTimer);
    cancelAnimationFrame(this.frame);
  }

  private schedule(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  private addActivity(item: ActivityItem, animated: boolean): void {
    const iconName: IconName =
      item.level === 'success' ? 'check' : item.level === 'warn' ? 'triangle-alert' : item.level === 'error' ? 'circle-x' : 'info';
    const time = new Date(item.time);
    const row = el('li', { className: 'pfd-feed__item' }, [
      kitIcon(iconName),
      el('span', { className: 'pfd-feed__text' }, [item.text]),
      el('span', { className: 'pfd-feed__time' }, [`${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`]),
    ]);
    row.dataset.level = item.level;
    this.feed.prepend(row);
    while (this.feed.children.length > 30) this.feed.lastElementChild?.remove();
    if (animated) enterRow(row);
  }

  private render(): void {
    const { state } = this.job;
    const { files, posts } = state;
    const finished = state.phase === 'done' || state.phase === 'stopped';
    const handled = files.done + files.skipped + files.failed;

    if (finished) this.steps.setStep(2, state.phase === 'done');
    else if (!state.crawlDone) this.steps.setStep(0);
    else this.steps.setStep(1);

    this.sPosts.set(formatNumber(posts.read + posts.fromCache));
    this.sFiles.set(`${formatNumber(files.done)}`, files.done ? 'success' : 'default');
    this.sSkipped.set(formatNumber(files.skipped + posts.skippedFilter + posts.skippedKnown + posts.skippedRestricted));
    this.sFailed.set(formatNumber(files.failed + posts.failed), files.failed + posts.failed ? 'danger' : 'default');

    const total = files.total;
    const c = state.crawl;
    const filesText = total ? t('job.filesOf', { done: formatNumber(handled), total: formatNumber(total) }) : '';
    if (!state.crawlDone && !finished) {
      // Scanning: posts read of those listed, or list pages of the known total
      const ratio = c.toRead ? c.read / c.toRead : c.pagesTotal ? c.pages / c.pagesTotal : null;
      setProgress(this.bar, ratio === null ? null : ratio * 100);
      const scan = c.toRead
        ? t('job.scanPosts', { read: formatNumber(c.read), total: formatNumber(c.toRead) })
        : c.pagesTotal
          ? t('job.scanPages', { page: formatNumber(c.pages), total: formatNumber(c.pagesTotal) })
          : c.pages
            ? t('job.scanPage', { page: formatNumber(c.pages) })
            : t('job.looking');
      this.line.replaceChildren(el('span', {}, [scan]), el('span', {}, [filesText || formatBytes(files.bytes)]));
    } else {
      setProgress(this.bar, total ? (handled / total) * 100 : state.crawlDone ? 100 : null);
      const idle = this.job.downloadMode === null ? t('job.listedPosts', { count: this.job.listed.length }) : finished ? '' : t('job.looking');
      this.line.replaceChildren(el('span', {}, [filesText || idle]), el('span', {}, [formatBytes(files.bytes)]));
    }
    const creator = c.creatorsTotal && !state.crawlDone ? t('job.scanCreator', { n: c.creators, total: c.creatorsTotal, name: c.creatorName }) : '';
    this.current.textContent = finished ? '' : [creator, state.current].filter(Boolean).join(' · ');

    // Rate-limit pause or daily limit
    const waiting = state.waitUntil > Date.now();
    if (state.phase === 'held' && state.holdReason) {
      this.showBanner(state.holdReason);
    } else if (waiting && !finished) {
      this.showBanner(t('job.waitBanner', { time: this.countdown(state.waitUntil) }));
      if (!this.waitTimer) {
        this.waitTimer = setInterval(() => {
          if (this.job.state.waitUntil <= Date.now()) {
            clearInterval(this.waitTimer!);
            this.waitTimer = null;
          }
          this.render();
        }, 1000);
      }
    } else this.banner.hidden = true;

    this.renderListed(finished);
    this.renderControls();
  }

  /** "Only list": the posts found so far, to tick before choosing how to save. */
  private renderListed(finished: boolean): void {
    const waiting = !finished && this.job.downloadMode === null;
    if (!waiting) {
      if (this.listed) {
        this.listedSlot.replaceChildren();
        this.listed = null;
      }
      return;
    }
    if (!this.listed) {
      this.listed = listedView(this.job);
      this.listedSlot.replaceChildren(this.listed);
      this.listedSize = this.job.listed.length;
    } else if (this.job.listed.length !== this.listedSize) {
      this.listedSize = this.job.listed.length;
      this.listed.refresh();
    }
  }

  private countdown(until: number): string {
    const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  private showBanner(text: string): void {
    this.banner.hidden = false;
    this.banner.replaceChildren(kitIcon('clock'), el('span', {}, [text]));
  }

  private renderControls(): void {
    const { phase } = this.job.state;
    if (phase === this.controlsKey) return;
    this.controlsKey = phase;
    const job = this.job;
    const nodes: HTMLElement[] = [];
    if (phase === 'ready') {
      // Only listed so far: pick how to save
      const zipFirst = defaultMode() === 'zip';
      const asZip = actionButton({ label: t('job.saveZip'), icon: 'archive', variant: zipFirst ? 'primary' : 'secondary', onClick: () => job.startDownloads('zip') });
      const asFiles = actionButton({ label: t('job.saveFiles'), icon: 'folders', variant: zipFirst ? 'secondary' : 'primary', onClick: () => job.startDownloads('files') });
      nodes.push(...(zipFirst ? [asZip, asFiles] : [asFiles, asZip]));
      nodes.push(actionButton({ label: t('job.cancel'), icon: 'x', variant: 'outline', onClick: () => job.stop() }));
    } else if (phase === 'packing') {
      nodes.push(el('div', { className: 'pfd-panel__note' }, [t('job.packing')]));
    } else if (phase === 'paused' || phase === 'held') {
      nodes.push(actionButton({ label: t('job.resume'), icon: 'play', onClick: () => job.startDownloads() }));
      nodes.push(actionButton({ label: t('job.stop'), icon: 'x', variant: 'outline', onClick: () => job.stop() }));
    } else if (phase === 'crawling' || phase === 'downloading') {
      nodes.push(actionButton({ label: t('job.pause'), icon: 'pause', variant: 'secondary', onClick: () => job.pause() }));
      nodes.push(actionButton({ label: t('job.stop'), icon: 'x', variant: 'outline', onClick: () => job.stop() }));
    } else {
      if (job.failedItems.length) {
        nodes.push(
          actionButton({
            label: t('job.retryFailed', { count: job.failedItems.length }),
            icon: 'refresh-cw',
            onClick: async () => {
              clearFinishedJob();
              await retryFailed(job);
            },
          }),
        );
        const list = button({ icon: 'file', variant: 'ghost', size: 'icon', ariaLabel: t('job.saveFailedList'), onClick: () => saveFailedList(job) });
        nodes.push(tooltip(list, { text: t('job.saveFailedList') }));
      }
      nodes.push(
        actionButton({
          label: t('job.close'),
          icon: 'check',
          variant: 'secondary',
          onClick: () => clearFinishedJob(),
        }),
      );
    }
    this.controls.replaceChildren(...nodes);
  }
}

// ---- actions ---------------------------------------------------------------------------------

function actionCard(action: PanelAction, page: PageInfo, busy: boolean): HTMLElement {
  const run = async (mode?: DownloadMode) => {
    if (busy) return;
    await action.run(page, mode);
  };
  const modes = action.modes !== false;
  const zip = modes && defaultMode() === 'zip';
  const label = modes ? t('action.download') : t('action.start');
  const main =
    action.style === 'hold'
      ? holdButton({ label, holdLabel: t('action.hold'), icon: action.icon, onConfirm: () => void run() })
      : actionButton({ label, icon: zip ? 'archive' : 'download', variant: action.style === 'secondary' ? 'secondary' : 'primary', onClick: () => run() });
  const variant = (mode: DownloadMode, icon: IconName, text: string) => {
    const b = button({ icon, variant: 'ghost', size: 'icon', ariaLabel: text, disabled: busy, onClick: () => void run(mode) });
    return tooltip(b, { text });
  };
  const extra =
    !modes
      ? []
      : [
          zip ? variant('files', 'folders', t('action.asFiles')) : variant('zip', 'archive', t('action.asZip')),
          variant('collect', 'list', t('action.collect')),
        ];
  if (busy) (main as HTMLButtonElement).disabled = true;
  const control = el('div', { className: 'pfd-action__controls' }, [...extra, main]);
  return el('div', { className: 'pfd-action' }, [
    el('div', { className: 'pfd-action__icon' }, [kitIcon(action.icon)]),
    el('div', { className: 'pfd-action__text' }, [
      el('div', { className: 'pfd-action__title' }, [action.title()]),
      action.description ? el('div', { className: 'pfd-action__desc' }, [action.description(page)]) : null,
    ]),
    control,
  ]);
}

/** "Only new posts" switch shown above the actions when history is on. */
function onlyNewOption(): HTMLElement | null {
  if (!isModuleEnabled('history')) return null;
  const box = checkbox({
    checked: getModuleSetting<boolean>('history', 'onlyNew'),
    onChange: (checked) => setModuleSetting('history', 'onlyNew', checked),
  });
  return el('label', { className: 'pfd-option' }, [
    box,
    el('span', {}, [t('panel.onlyNew'), el('small', {}, [t('panel.onlyNewHint')])]),
  ]);
}

// ---- panel -----------------------------------------------------------------------------------

function renderBody(): void {
  if (!panel) return;
  const page = getCurrentPage();
  const body = panel.querySelector<HTMLElement>('.pfd-panel__body')!;
  panel.querySelector('.pfd-panel__context')!.textContent = page ? pageContext(page) : '';
  const job = currentJob();
  const busy = isBusy();
  const parts: Array<HTMLElement | null> = [];

  if (job) {
    if (jobView?.job !== job) {
      jobView?.destroy();
      jobView = new JobView(job);
    }
    parts.push(jobView.root);
  } else {
    jobView?.destroy();
    jobView = null;
  }

  const actions = page ? actionsFor(page) : [];
  if (actions.some((a) => a.scoped) && !busy) {
    parts.push(el('div', { className: 'pfd-panel__section-title' }, [t('scope.title')]));
    parts.push(scopeBlock());
  }
  if (actions.length) {
    parts.push(el('div', { className: 'pfd-panel__section-title' }, [t('panel.actions')]));
    parts.push(onlyNewOption());
    parts.push(el('div', { className: 'pfd-actions' }, actions.map((a) => actionCard(a, page!, busy))));
    if (busy) parts.push(el('div', { className: 'pfd-panel__note' }, [t('panel.busy')]));
  } else if (!job) {
    parts.push(
      el('div', { className: 'pfd-panel__note' }, [t('panel.nothingHere')]),
    );
  }
  body.replaceChildren(...parts.filter((p): p is HTMLElement => !!p));
}

function buildPanel(): HTMLElement {
  const close = button({ icon: 'x', variant: 'ghost', size: 'icon', ariaLabel: t('common.close'), onClick: () => togglePanel(false) });
  const settings = button({ icon: 'settings', variant: 'ghost', size: 'icon', ariaLabel: t('panel.settings'), onClick: () => openSettings() });
  const node = el('div', { className: 'pfd-panel', role: 'dialog' }, [
    el('div', { className: 'pfd-panel__head' }, [
      el('div', { className: 'pfd-panel__logo' }, [kitIcon('download')]),
      el('div', { className: 'pfd-panel__titles' }, [
        el('div', { className: 'pfd-panel__title' }, ['BetterFanbox']),
        el('div', { className: 'pfd-panel__context' }),
      ]),
      settings,
      close,
    ]),
    el('div', { className: 'pfd-panel__body' }),
  ]);
  node.setAttribute('aria-label', 'BetterFanbox');
  node.dataset.side = side();
  makeDraggable(node, node.querySelector<HTMLElement>('.pfd-panel__head')!);
  node.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      togglePanel(false);
    }
  });
  return node;
}

// ---- the panel follows the button ------------------------------------------------------------
//
// The panel always sits next to the download button: above it when there is more room above, else
// below, lined up with the button's outer edge. Dragging the button carries an open panel along;
// dragging the panel by its header carries the button. Only the button's place is saved.

const GAP = 12;
const EDGE = 8;

/** Puts an open panel next to the button (in the corner too, where the button has no saved place). */
function placeNearDock(node: HTMLElement): void {
  if (!dock) return;
  const d = dock.getBoundingClientRect();
  const width = node.getBoundingClientRect().width || Math.min(400, window.innerWidth - 32);
  const rightHalf = d.left + d.width / 2 > window.innerWidth / 2;
  const x = Math.min(Math.max(EDGE, rightHalf ? d.right - width : d.left), Math.max(EDGE, window.innerWidth - width - EDGE));
  const above = d.top - EDGE >= window.innerHeight - d.bottom - EDGE;
  node.style.left = `${Math.round(x)}px`;
  // Anchored by the edge next to the button, so growing content never covers it
  if (above) {
    node.style.top = 'auto';
    node.style.bottom = `${Math.round(window.innerHeight - d.top + GAP)}px`;
    node.style.maxHeight = `min(78vh, ${Math.max(160, Math.round(d.top - GAP - EDGE))}px)`;
  } else {
    node.style.bottom = 'auto';
    node.style.top = `${Math.round(d.bottom + GAP)}px`;
    node.style.maxHeight = `min(78vh, ${Math.max(160, Math.round(window.innerHeight - d.bottom - GAP - EDGE))}px)`;
  }
  node.dataset.moved = '';
}

/** Where the panel grows from when it opens: the corner next to the button. */
function panelOrigin(node: HTMLElement): string {
  const d = dock?.getBoundingClientRect();
  const right = d ? d.left + d.width / 2 > window.innerWidth / 2 : side() !== 'left';
  return `${node.style.top === 'auto' ? 'bottom' : 'top'} ${right ? 'right' : 'left'}`;
}

function placeDock(x: number, y: number): void {
  if (!dock) return;
  const size = dock.offsetWidth || 52;
  dock.style.left = `${Math.round(Math.min(Math.max(EDGE, x), window.innerWidth - size - EDGE))}px`;
  dock.style.top = `${Math.round(Math.min(Math.max(EDGE, y), window.innerHeight - size - EDGE))}px`;
  dock.dataset.moved = '';
}

function saveDockPosition(): void {
  if (dock && 'moved' in dock.dataset) setModuleSetting('look', 'dockPos', `${parseInt(dock.style.left, 10)},${parseInt(dock.style.top, 10)}`);
}

/** The saved button position, or the corner when there is none. */
function applyDockPosition(): void {
  if (!dock) return;
  const m = /^(-?d+),(-?d+)$/.exec(getModuleSetting<string>('look', 'dockPos') || '');
  if (m) placeDock(Number(m[1]), Number(m[2]));
  else {
    dock.style.left = dock.style.top = '';
    delete dock.dataset.moved;
  }
}

/** Back to the corner chosen in the settings, panel included. */
function resetPosition(): void {
  setModuleSetting('look', 'dockPos', '');
  setModuleSetting('look', 'panelPos', '');
  applyDockPosition();
  if (panel) placeNearDock(panel);
}

/** Drag the panel by its header (it takes the button along); double-click puts both back. */
function makeDraggable(node: HTMLElement, handle: HTMLElement): void {
  handle.title = t('panel.dragHint');
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !dock || (event.target as HTMLElement).closest('button')) return;
    const d = dock.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    handle.setPointerCapture(event.pointerId);
    node.dataset.dragging = '';
    const move = (e: PointerEvent) => {
      placeDock(d.left + e.clientX - startX, d.top + e.clientY - startY);
      placeNearDock(node);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      delete node.dataset.dragging;
      saveDockPosition();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
  handle.addEventListener('dblclick', (event) => {
    if (!(event.target as HTMLElement).closest('button')) resetPosition();
  });
}

window.addEventListener('resize', () => {
  if (dock && 'moved' in dock.dataset) placeDock(parseInt(dock.style.left, 10), parseInt(dock.style.top, 10));
  if (panel) placeNearDock(panel);
});

let dragged = false;

/** Drag the button anywhere, an open panel follows; a short press still opens the panel. */
function makeDockDraggable(button: HTMLButtonElement): void {
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const rect = button.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    dragged = false;
    // Capture now: a fast first move can already be outside the button
    button.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => {
      if (!dragged && Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return;
      if (!dragged) {
        dragged = true;
        button.dataset.dragging = '';
      }
      placeDock(rect.left + e.clientX - startX, rect.top + e.clientY - startY);
      if (panel) placeNearDock(panel);
    };
    const up = () => {
      button.removeEventListener('pointermove', move);
      button.removeEventListener('pointerup', up);
      button.removeEventListener('pointercancel', up);
      delete button.dataset.dragging;
      if (dragged) saveDockPosition();
    };
    button.addEventListener('pointermove', move);
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
  });
}

export function togglePanel(force?: boolean): void {
  const open = force ?? !panelOpen;
  if (open === panelOpen) return;
  panelOpen = open;
  if (open) {
    panel = buildPanel();
    portal(panel);
    renderBody();
    placeNearDock(panel);
    void popIn(panel, panelOrigin(panel));
    panel.querySelector<HTMLElement>('.pfd-w-act, button')?.focus({ preventScroll: true });
  } else if (panel) {
    const node = panel;
    panel = null;
    jobView?.destroy();
    jobView = null;
    void popOut(node).then(() => node.remove());
    dock?.focus({ preventScroll: true });
  }
}

function updateDock(): void {
  if (!dock || !dockRing || !dockBadge) return;
  const job = currentJob();
  dock.dataset.side = side();
  if (!job || !isBusy()) {
    dockRing.setValue(null);
    dockBadge.textContent = job?.state.phase === 'done' && job.state.files.done ? '✓' : '';
    return;
  }
  const { files } = job.state;
  const handled = files.done + files.skipped + files.failed;
  dockRing.setValue(files.total ? handled / files.total : 0.02);
  const left = files.total - handled;
  dockBadge.textContent = left > 0 ? (left > 999 ? '999+' : String(left)) : '';
}

// ---- settings shortcut next to the button ----------------------------------------------------

let gearTimer = 0;

/** Puts the settings shortcut beside the button, on the side facing the middle of the screen. */
function placeGear(): void {
  if (!dock || !dockGear) return;
  const d = dock.getBoundingClientRect();
  const size = dockGear.offsetWidth || 34;
  const toLeft = d.left + d.width / 2 > window.innerWidth / 2;
  dockGear.style.left = `${Math.round(toLeft ? d.left - size - 8 : d.right + 8)}px`;
  dockGear.style.top = `${Math.round(d.top + (d.height - size) / 2)}px`;
}

function showGear(): void {
  if (!dockGear || !dock || 'dragging' in dock.dataset) return;
  clearTimeout(gearTimer);
  placeGear();
  dockGear.dataset.show = '';
}

/** Hides it after a moment, so the pointer can travel from the button to it. */
function hideGear(now = false): void {
  clearTimeout(gearTimer);
  const hide = () => {
    if (dockGear) delete dockGear.dataset.show;
  };
  if (now) hide();
  else gearTimer = window.setTimeout(hide, 280);
}

function mountGear(): void {
  if (!dock) return;
  dockGear = el('button', { type: 'button', className: 'pfd-dock-gear', title: t('panel.settings') }, [kitIcon('settings')]);
  dockGear.setAttribute('aria-label', t('panel.settings'));
  dockGear.addEventListener('click', () => {
    hideGear(true);
    openSettings();
  });
  for (const node of [dock, dockGear]) {
    node.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') showGear();
    });
    node.addEventListener('pointerleave', () => hideGear());
  }
  // Keyboard: tabbing onto the button shows it too, and it is the next stop
  dock.addEventListener('focus', () => dock?.matches(':focus-visible') && showGear());
  dockGear.addEventListener('focus', showGear);
  dockGear.addEventListener('blur', () => hideGear());
  dock.addEventListener('pointerdown', () => hideGear(true));
  portal(dockGear);
  onLanguageChange(() => {
    if (!dockGear) return;
    dockGear.title = t('panel.settings');
    dockGear.setAttribute('aria-label', t('panel.settings'));
  });
}

let dockFrame = 0;
const scheduleDock = () => {
  if (dockFrame) return;
  dockFrame = requestAnimationFrame(() => {
    dockFrame = 0;
    updateDock();
  });
};

/** Creates the dock and wires everything; called once by the core module. */
export function mountUi(): void {
  addKitStyles('pfd-app', appStyles);
  dockRing = ring();
  dockBadge = el('span', { className: 'pfd-dock__badge' });
  dock = el('button', { type: 'button', className: 'pfd-dock' }, [kitIcon('download'), dockRing, dockBadge]);
  dock.setAttribute('aria-label', t('dock.label'));
  dock.title = t('dock.title');
  dock.addEventListener('click', () => {
    // The click that ends a drag does not toggle the panel
    if (dragged) {
      dragged = false;
      return;
    }
    togglePanel();
  });
  makeDockDraggable(dock);
  portal(dock);
  mountGear();
  applyDockPosition();
  updateDock();

  let jobOff: (() => void) | null = null;
  jobEvents.on('job', (job) => {
    jobOff?.();
    jobOff = job
      ? (() => {
          const a = job.on('change', scheduleDock);
          const b = job.on('finish', () => {
            if (dock) bump(dock);
            renderBody();
          });
          return () => {
            a();
            b();
          };
        })()
      : null;
    updateDock();
    if (job) togglePanel(true);
    renderBody();
  });
  actionEvents.on('change', () => renderBody());
  onPageChange(() => queueMicrotask(renderBody));
  onLanguageChange(() => {
    if (dock) dock.setAttribute('aria-label', t('dock.label'));
    jobView?.destroy();
    jobView = null;
    renderBody();
  });

  window.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyX') {
      e.preventDefault();
      togglePanel();
      return;
    }
    // Escape closes the panel when focus is not in the page's own fields and no dialog is open
    if (e.key === 'Escape' && panelOpen && !e.defaultPrevented) {
      const active = document.activeElement;
      const inPage = active && active !== document.body && active.id !== 'pfd-root';
      if (!inPage && !getKitRoot().querySelector('.pfd-ui-dialog')) togglePanel(false);
    }
  });
}

export function refreshPanel(): void {
  applyDockPosition();
  if (panel) {
    panel.dataset.side = side();
    placeNearDock(panel);
  }
  updateDock();
  renderBody();
}
