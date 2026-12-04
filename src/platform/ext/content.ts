import type { DownloadRequest, DownloadResult, Platform } from '../types';
import type { DownloadAck, DownloadMessage, FetchReply, ToBackground, ToContent } from './messages';

const isFirefox = navigator.userAgent.includes('Firefox');

const pending = new Map<string, (result: DownloadResult) => void>();
const openHandlers: Array<() => void> = [];

chrome.runtime.onMessage.addListener((message: ToContent) => {
  if (message?.type === 'pfd:download-done') {
    const resolve = pending.get(message.token);
    if (!resolve) return;
    pending.delete(message.token);
    const { ok, bytes, canceled, serverFailed, error } = message;
    resolve({ ok, bytes, canceled, serverFailed, error });
  } else if (message?.type === 'pfd:open') {
    [...openHandlers].forEach((fn) => fn());
  }
});

function send<T>(message: ToBackground): Promise<T> {
  return chrome.runtime.sendMessage(message) as Promise<T>;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Saves through an <a download> link: Firefox for Android has no downloads API. */
function anchorDownload(request: DownloadRequest): DownloadResult {
  const href = request.blob ? URL.createObjectURL(request.blob) : request.url!;
  const a = document.createElement('a');
  a.href = href;
  a.download = request.filename.split('/').pop() || 'file';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (request.blob) setTimeout(() => URL.revokeObjectURL(href), 60_000);
  return { ok: true };
}

let counter = 0;

/** Above this a data: URL is too big to pass to Chrome's service worker (message limit 64 MiB). */
const DATA_URL_LIMIT = 32 * 1024 * 1024;

async function download(request: DownloadRequest): Promise<DownloadResult> {
  if (request.signal?.aborted) return { ok: false, canceled: true };
  // A big generated file (an archive part) on Chrome: save it through a link, into the download folder.
  if (request.blob && !isFirefox && request.blob.size > DATA_URL_LIMIT) {
    return { ...anchorDownload(request), bytes: request.blob.size };
  }
  const token = `${Date.now().toString(36)}-${(++counter).toString(36)}`;
  const message: DownloadMessage = { type: 'pfd:download', token, filename: request.filename, conflict: request.conflict };
  if (request.blob) {
    // Chrome's service worker cannot make blob: URLs and cannot receive a Blob, so it gets a data: URL;
    // Firefox's background takes the Blob and makes its own blob: URL.
    if (isFirefox) message.blob = request.blob;
    else message.url = await blobToDataUrl(request.blob);
  } else {
    message.url = request.url;
  }

  const done = new Promise<DownloadResult>((resolve) => pending.set(token, resolve));
  const onAbort = () => void send({ type: 'pfd:cancel', token }).catch(() => {});
  request.signal?.addEventListener('abort', onAbort, { once: true });

  let ack: DownloadAck;
  try {
    ack = await send<DownloadAck>(message);
  } catch (error) {
    pending.delete(token);
    return { ok: false, error: String((error as Error)?.message ?? error) };
  }
  if (!ack?.accepted) {
    pending.delete(token);
    if (ack && 'unsupported' in ack && ack.unsupported) return anchorDownload(request);
    return { ok: false, error: ack && 'error' in ack ? ack.error : 'download rejected' };
  }
  try {
    return await done;
  } finally {
    request.signal?.removeEventListener('abort', onAbort);
  }
}

async function fetchBlob(url: string): Promise<Blob> {
  const reply = await send<FetchReply>({ type: 'pfd:fetch', url });
  if (!reply?.ok) throw new Error(reply ? reply.error : 'fetch failed');
  return (await fetch(reply.dataUrl)).blob();
}

export const extensionPlatform: Platform = {
  kind: 'extension',
  storage: {
    get: async <T>(key: string) => (await chrome.storage.local.get(key))[key] as T | undefined,
    set: (key, value) => chrome.storage.local.set({ [key]: value }),
    remove: (key) => chrome.storage.local.remove(key),
  },
  download,
  fetchBlob,
  supportsFolders: true,
  notify: (title, text) => void send({ type: 'pfd:notify', title, text }).catch(() => {}),
  onOpenRequest: (handler) => void openHandlers.push(handler),
  assetUrl: (path) => chrome.runtime.getURL(path),
};
