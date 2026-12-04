/**
 * Extension background (Chrome service worker / Firefox background scripts).
 * Hands files to chrome.downloads and tells the tab when each one finishes. The mapping from a
 * download id to its tab lives in storage.session, one key per download, so a worker that was
 * stopped between start and finish still knows whom to tell, and nothing big is ever rewritten.
 */
import type { DownloadAck, DownloadDoneMessage, FetchReply, ToBackground } from '../platform/ext/messages';

interface Pending {
  tabId: number;
  token: string;
  blobUrl?: string;
}

const session = chrome.storage.session ?? chrome.storage.local;
const key = (id: number) => `pfd:dl:${id}`;
const tokenKey = (token: string) => `pfd:tok:${token}`;
const hasDownloads = typeof chrome.downloads?.download === 'function';

async function startDownload(message: Extract<ToBackground, { type: 'pfd:download' }>, tabId: number): Promise<DownloadAck> {
  if (!hasDownloads) return { accepted: false, error: 'no downloads API', unsupported: true };
  let url = message.url;
  let blobUrl: string | undefined;
  if (message.blob && typeof URL.createObjectURL === 'function') {
    blobUrl = URL.createObjectURL(message.blob);
    url = blobUrl;
  }
  if (!url) return { accepted: false, error: 'nothing to download' };
  try {
    const id = await chrome.downloads.download({
      url,
      filename: message.filename,
      conflictAction: message.conflict,
      saveAs: false,
    });
    const record: Pending = { tabId, token: message.token, ...(blobUrl ? { blobUrl } : {}) };
    await session.set({ [key(id)]: record, [tokenKey(message.token)]: id });
    return { accepted: true };
  } catch (error) {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    return { accepted: false, error: String((error as Error)?.message ?? error) };
  }
}

async function finish(id: number, result: Omit<DownloadDoneMessage, 'type' | 'token'>): Promise<void> {
  const stored = (await session.get(key(id)))[key(id)] as Pending | undefined;
  if (!stored) return;
  await session.remove([key(id), tokenKey(stored.token)]);
  if (stored.blobUrl) URL.revokeObjectURL(stored.blobUrl);
  const message: DownloadDoneMessage = { type: 'pfd:download-done', token: stored.token, ...result };
  chrome.tabs.sendMessage(stored.tabId, message).catch(() => {});
}

if (hasDownloads) {
  chrome.downloads.onChanged.addListener(async (delta) => {
    if (delta.state?.current === 'complete') {
      const [item] = await chrome.downloads.search({ id: delta.id });
      const bytes = item && item.fileSize > 0 ? item.fileSize : item?.bytesReceived;
      await finish(delta.id, { ok: true, ...(bytes !== undefined ? { bytes } : {}) });
    } else if (delta.error?.current) {
      const error = delta.error.current;
      await finish(delta.id, {
        ok: false,
        error,
        canceled: error === 'USER_CANCELED',
        serverFailed: error.startsWith('SERVER_') || error.startsWith('NETWORK_'),
      });
    }
  });
}

async function cancel(token: string): Promise<void> {
  const id = (await session.get(tokenKey(token)))[tokenKey(token)] as number | undefined;
  if (id !== undefined) await chrome.downloads.cancel(id).catch(() => {});
}

async function fetchAsDataUrl(url: string): Promise<FetchReply> {
  try {
    const response = await fetch(url, { credentials: 'include' });
    if (!response.ok) return { ok: false, error: `HTTP ${response.status}` };
    // A data: URL above ~48 MiB does not fit through runtime messaging: the caller saves it as a file.
    if (Number(response.headers.get('content-length') || 0) > 48 * 1024 * 1024) {
      void response.body?.cancel();
      return { ok: false, error: 'too large to read' };
    }
    const buffer = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let i = 0; i < buffer.length; i += 0x8000) binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
    const type = response.headers.get('content-type') || 'application/octet-stream';
    return { ok: true, type, dataUrl: `data:${type};base64,${btoa(binary)}` };
  } catch (error) {
    return { ok: false, error: String((error as Error)?.message ?? error) };
  }
}

chrome.runtime.onMessage.addListener((message: ToBackground, sender, sendResponse) => {
  const tabId = sender.tab?.id;
  switch (message?.type) {
    case 'pfd:download':
      if (tabId === undefined) return false;
      startDownload(message, tabId).then(sendResponse);
      return true;
    case 'pfd:cancel':
      cancel(message.token).then(() => sendResponse(true));
      return true;
    case 'pfd:fetch':
      fetchAsDataUrl(message.url).then(sendResponse);
      return true;
    case 'pfd:notify':
      chrome.notifications?.create({
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/logo128.png'),
        title: message.title,
        message: message.text,
      });
      return false;
    default:
      return false;
  }
});

chrome.action.onClicked.addListener((tab) => {
  if (tab.id !== undefined) chrome.tabs.sendMessage(tab.id, { type: 'pfd:open' }).catch(() => {});
});
