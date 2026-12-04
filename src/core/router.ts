import { pageFromUrl } from './page';
import { syncModules, updateModules } from './registry';
import type { PageInfo } from './types';

/**
 * Fanbox is a client-side app. A content script cannot see the page's own pushState calls, so
 * navigation is noticed the cheap way: `popstate`, and one MutationObserver whose batched callback
 * compares the address (the app always rewrites the DOM when it navigates). No timers, no polling.
 */

const DEBOUNCE = 120;
const MAX_WAIT = 600;

let lastHref = '';
let timer: ReturnType<typeof setTimeout> | null = null;
let firstQueued = 0;
const pageListeners = new Set<(page: PageInfo) => void>();

export function onPageChange(fn: (page: PageInfo) => void): () => void {
  pageListeners.add(fn);
  return () => pageListeners.delete(fn);
}

function reconcile(): void {
  timer = null;
  firstQueued = 0;
  const href = location.href;
  if (href !== lastHref) {
    lastHref = href;
    const page = pageFromUrl(href);
    [...pageListeners].forEach((fn) => fn(page));
    syncModules(page);
  }
  updateModules();
}

function schedule(): void {
  const now = Date.now();
  if (!firstQueued) firstQueued = now;
  if (timer) clearTimeout(timer);
  const wait = now - firstQueued >= MAX_WAIT ? 0 : DEBOUNCE;
  timer = setTimeout(() => requestAnimationFrame(reconcile), wait);
}

/** Our own nodes (kit host, injected widgets) never wake the router. */
function isOwn(node: Node): boolean {
  const element = node instanceof Element ? node : node.parentElement;
  return !!element?.closest('[data-pfd], #pfd-root');
}

export function startRouter(): void {
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (isOwn(m.target)) continue;
      const nodes = [...m.addedNodes, ...m.removedNodes];
      if (nodes.length && nodes.every(isOwn)) continue;
      schedule();
      return;
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('popstate', schedule);
  reconcile();
}
