import { Zip, ZipPassThrough } from 'fflate';

/**
 * One ZIP for a whole task, written as files arrive.
 *
 * - Stream: where the browser has the File System Access API (Chrome, Edge), the archive goes
 *   straight into a file the user picked, chunk by chunk: any size, little memory.
 * - Parts: elsewhere (Firefox) it is built in memory and saved whenever it reaches `partBytes`,
 *   as "name (part N).zip".
 *
 * Entries are only "committed" (reported through onCommit, so the history can record them) once
 * the file or part that holds them is complete on disk.
 */

export interface EntryMeta {
  key?: string;
  postId: string;
}

export interface ArchiveOptions {
  /** File name without .zip, used for parts. */
  name: string;
  handle: FileSystemFileHandle | null;
  partBytes: number;
  /** Saves a finished part; resolves true when it was saved. */
  save: (blob: Blob, filename: string) => Promise<boolean>;
  onCommit: (entries: EntryMeta[]) => void;
}

type PickResult = FileSystemFileHandle | 'cancel' | 'unavailable';

/** Whether the archive can be streamed into a file the user picks. */
export function canStreamArchive(): boolean {
  return typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function';
}

/** Asks where to save the archive. Must run inside a click (user activation). */
export async function pickArchiveFile(name: string): Promise<PickResult> {
  if (!canStreamArchive()) return 'unavailable';
  try {
    const picker = (window as unknown as { showSaveFilePicker: (o: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
    return await picker({ suggestedName: `${name}.zip`, types: [{ description: 'ZIP', accept: { 'application/zip': ['.zip'] } }] });
  } catch (error) {
    // AbortError: the user closed the dialog. Anything else (no activation, blocked in a frame): fall back.
    return (error as Error)?.name === 'AbortError' ? 'cancel' : 'unavailable';
  }
}

export class ArchiveWriter {
  private zip: Zip | null = null;
  private writable: FileSystemWritableFileStream | null = null;
  private chunks: Uint8Array[] = [];
  private bytes = 0;
  private part = 0;
  private entries: EntryMeta[] = [];
  private names = new Set<string>();
  private tail: Promise<unknown> = Promise.resolve();
  private writing: Promise<unknown> = Promise.resolve();
  private ended: (() => void) | null = null;
  private failed: Error | null = null;
  private closed = false;

  constructor(private readonly opts: ArchiveOptions) {}

  get streaming(): boolean {
    return !!this.opts.handle;
  }

  async open(): Promise<void> {
    if (this.opts.handle) this.writable = await this.opts.handle.createWritable();
    this.startZip();
  }

  private startZip(): void {
    this.chunks = [];
    this.bytes = 0;
    this.names.clear();
    this.zip = new Zip((error, chunk, final) => {
      if (error) {
        this.failed = error;
        return;
      }
      if (this.writable) {
        const writable = this.writable;
        this.writing = this.writing.then(() => writable.write(chunk as unknown as BufferSource));
      } else {
        this.chunks.push(chunk);
        this.bytes += chunk.length;
      }
      if (final) this.ended?.();
    });
  }

  /** Adds one file. Calls are serialized; the promise settles once the data is in the archive. */
  add(path: string, data: Uint8Array, meta: EntryMeta): Promise<void> {
    const run = this.tail.then(async () => {
      if (this.failed) throw this.failed;
      if (this.closed) throw new Error('archive closed');
      let name = path;
      for (let n = 2; this.names.has(name); n++) name = path.replace(/(\.[^./]+)?$/, ` (${n})$1`);
      this.names.add(name);
      const entry = new ZipPassThrough(name);
      entry.mtime = new Date();
      this.zip!.add(entry);
      entry.push(data, true);
      this.entries.push(meta);
      if (this.writable) await this.writing;
      else if (this.bytes >= this.opts.partBytes) await this.flushPart(true);
    });
    this.tail = run.catch(() => undefined);
    return run;
  }

  private endZip(): Promise<void> {
    return new Promise((resolve) => {
      this.ended = resolve;
      this.zip!.end();
    });
  }

  /** Saves the in-memory part and starts the next one. */
  private async flushPart(more: boolean): Promise<void> {
    await this.endZip();
    this.part++;
    const single = !more && this.part === 1;
    const filename = single ? `${this.opts.name}.zip` : `${this.opts.name} (part ${this.part}).zip`;
    const blob = new Blob(this.chunks as BlobPart[], { type: 'application/zip' });
    const entries = this.entries;
    this.entries = [];
    this.chunks = [];
    const ok = await this.opts.save(blob, filename);
    if (ok) this.opts.onCommit(entries);
    if (more) this.startZip();
  }

  /** Finishes the archive (the last part, or the streamed file). */
  async close(): Promise<void> {
    await this.tail;
    if (this.closed) return;
    this.closed = true;
    if (this.writable) {
      await this.endZip();
      await this.writing;
      await this.writable.close();
      this.opts.onCommit(this.entries);
      this.entries = [];
    } else if (this.entries.length) {
      await this.flushPart(false);
    }
    if (this.failed) throw this.failed;
  }

  /** Drops what is not saved yet (a stopped task). Parts already saved stay. */
  async abort(): Promise<void> {
    this.closed = true;
    this.chunks = [];
    this.entries = [];
    await this.writable?.abort().catch(() => undefined);
  }
}
