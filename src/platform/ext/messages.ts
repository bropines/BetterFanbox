/** Messages between the content script and the extension background. */

export interface DownloadMessage {
  type: 'pfd:download';
  token: string;
  /** Remote URL, a data: URL (Chrome) or omitted when `blob` is sent (Firefox). */
  url?: string;
  blob?: Blob;
  filename: string;
  conflict: 'uniquify' | 'overwrite' | 'prompt';
}

export interface CancelMessage {
  type: 'pfd:cancel';
  token: string;
}

export interface FetchMessage {
  type: 'pfd:fetch';
  url: string;
}

export interface NotifyMessage {
  type: 'pfd:notify';
  title: string;
  text: string;
}

export type ToBackground = DownloadMessage | CancelMessage | FetchMessage | NotifyMessage;

export interface DownloadDoneMessage {
  type: 'pfd:download-done';
  token: string;
  ok: boolean;
  bytes?: number;
  canceled?: boolean;
  serverFailed?: boolean;
  error?: string;
}

export interface OpenMessage {
  type: 'pfd:open';
}

export type ToContent = DownloadDoneMessage | OpenMessage;

/** Reply to pfd:download: either the browser accepted it (and pfd:download-done follows) or it failed at once. */
export type DownloadAck = { accepted: true } | { accepted: false; error: string; unsupported?: boolean };

export type FetchReply = { ok: true; dataUrl: string; type: string } | { ok: false; error: string };
