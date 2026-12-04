import {
  GM_deleteValue,
  GM_download,
  GM_getValue,
  GM_info,
  GM_notification,
  GM_registerMenuCommand,
  GM_setValue,
  GM_xmlhttpRequest,
} from '$';
import type { DownloadRequest, DownloadResult, Platform } from '../types';
import { fitPath } from '../../services/naming';

const ASSET_BASE = 'https://raw.githubusercontent.com/bropines/BetterFanbox/complex-rework/public/';
const REFERER = 'https://www.fanbox.cc/';

const handler = (() => {
  try {
    return GM_info?.scriptHandler ?? '';
  } catch {
    return '';
  }
})();

const hasGmDownload = typeof GM_download === 'function';
/**
 * Tampermonkey (and ScriptCat) put `a/b/c.jpg` into subfolders through the browser's downloads API.
 * Violentmonkey, AdGuard and the rest save through a link, which keeps only the last part of the name:
 * there each post goes into one ZIP instead (see services/zipPost).
 */
const folders = hasGmDownload && /tampermonkey|scriptcat/i.test(handler);

// Values are stored as JSON strings: AdGuard drops objects written with GM_setValue on reload.
const storage: Platform['storage'] = {
  get: async <T>(key: string) => {
    const raw = GM_getValue<string | undefined>(key, undefined);
    if (raw === undefined || raw === null) return undefined;
    try {
      return (typeof raw === 'string' ? JSON.parse(raw) : raw) as T;
    } catch {
      return undefined;
    }
  },
  set: async (key, value) => GM_setValue(key, JSON.stringify(value)),
  remove: async (key) => GM_deleteValue(key),
};

function fetchBlob(url: string, signal?: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const control = GM_xmlhttpRequest({
      method: 'GET',
      url,
      responseType: 'blob',
      headers: { Referer: REFERER },
      onload: (response) => {
        if (response.status < 200 || response.status >= 300) {
          reject(Object.assign(new Error(`HTTP ${response.status}`), { status: response.status }));
          return;
        }
        const body = response.response as unknown;
        if (body instanceof Blob) resolve(body);
        else if (body instanceof ArrayBuffer) resolve(new Blob([body]));
        else reject(new Error('the userscript manager returned no binary data'));
      },
      onerror: () => reject(new Error('network error')),
      ontimeout: () => reject(new Error('timeout')),
      onabort: () => reject(new DOMException('aborted', 'AbortError')),
    });
    signal?.addEventListener('abort', () => control?.abort?.(), { once: true });
  });
}

function anchorSave(blob: Blob, filename: string): void {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename.split('/').pop() || 'file';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

function gmDownload(request: DownloadRequest, url: string): Promise<DownloadResult> {
  return new Promise((resolve) => {
    let bytes: number | undefined;
    // Without folders the path becomes one name, which must still fit 255
    const name = folders ? request.filename : fitPath(request.filename.replace(/\//g, ' - '));
    const control = GM_download({
      url,
      name,
      saveAs: false,
      conflictAction: request.conflict,
      headers: { Referer: REFERER },
      // GM_download reports no size on load; the last progress event carries it.
      onprogress: (event: { total?: number; loaded?: number }) => {
        const size = Number(event?.total || event?.loaded || 0);
        if (size > 0) bytes = size;
      },
      onload: () => resolve({ ok: true, bytes }),
      onerror: (event) => {
        const error = String((event as { error?: string })?.error ?? 'download failed');
        resolve({
          ok: false,
          error,
          canceled: /cancel|abort/i.test(error),
          serverFailed: /server|network|xhr_failed|404|403/i.test(error),
        });
      },
      ontimeout: () => resolve({ ok: false, error: 'timeout', serverFailed: true }),
    });
    request.signal?.addEventListener(
      'abort',
      () => {
        control?.abort?.();
        resolve({ ok: false, canceled: true });
      },
      { once: true },
    );
  });
}

async function download(request: DownloadRequest): Promise<DownloadResult> {
  if (request.signal?.aborted) return { ok: false, canceled: true };
  if (hasGmDownload) {
    if (request.blob) {
      const href = URL.createObjectURL(request.blob);
      try {
        return { ...(await gmDownload(request, href)), bytes: request.blob.size };
      } finally {
        setTimeout(() => URL.revokeObjectURL(href), 60_000);
      }
    }
    return gmDownload(request, request.url!);
  }
  // No GM_download (AdGuard): read the file, then save it through a link.
  try {
    const blob = request.blob ?? (await fetchBlob(request.url!, request.signal));
    anchorSave(blob, request.filename);
    return { ok: true, bytes: blob.size };
  } catch (error) {
    const status = (error as { status?: number }).status;
    return { ok: false, error: String((error as Error).message), serverFailed: status !== undefined && status >= 500 };
  }
}

export const userscriptPlatform: Platform = {
  kind: 'userscript',
  storage,
  download,
  fetchBlob,
  supportsFolders: folders,
  notify: (title, text) => {
    if (typeof GM_notification === 'function') GM_notification({ title, text, timeout: 6000 });
    else if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body: text });
  },
  onOpenRequest: (fn) => {
    if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand('BetterFanbox', fn);
  },
  assetUrl: (path) => ASSET_BASE + path,
};
