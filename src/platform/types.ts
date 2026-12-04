/**
 * Everything that differs between the extension and the userscript. The rest of the code talks
 * only to this interface (`getPlatform()`), never to `chrome.*` or `GM_*` directly.
 */

export type ConflictAction = 'uniquify' | 'overwrite' | 'prompt';

export interface DownloadRequest {
  /** Remote file (downloads.fanbox.cc, pixiv.pximg.net). */
  url?: string;
  /** Generated file (text, HTML, fan card). */
  blob?: Blob;
  /** Path relative to the browser's download folder, with `/` separators. */
  filename: string;
  conflict: ConflictAction;
  signal?: AbortSignal;
}

export interface DownloadResult {
  ok: boolean;
  /** Bytes written, when the platform can tell. */
  bytes?: number;
  /** The user cancelled it in the browser's download UI. */
  canceled?: boolean;
  /** The server answered with an error (the thumbnail can be tried instead). */
  serverFailed?: boolean;
  error?: string;
}

export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface Platform {
  kind: 'extension' | 'userscript' | 'test';
  /** Settings and small global data. Shared by every fanbox.cc subdomain. */
  storage: KeyValueStore;
  download(request: DownloadRequest): Promise<DownloadResult>;
  /** Reads a remote file into memory (fan card images, ZIP fallback). */
  fetchBlob(url: string, signal?: AbortSignal): Promise<Blob>;
  /** Whether names with `/` end up in subfolders. */
  supportsFolders: boolean;
  notify(title: string, text: string): void;
  /** Toolbar button (extension) or menu command (userscript). */
  onOpenRequest(handler: () => void): void;
  /** URL of a bundled asset (fan card mask, logo). */
  assetUrl(path: string): string;
}
