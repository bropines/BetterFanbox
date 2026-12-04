import { getPlatform } from '../platform';

/**
 * What was downloaded before. Kept in platform storage, so every fanbox.cc subdomain sees the same
 * history (IndexedDB would be per subdomain). Held in memory after the first load and written in
 * batches, never once per file.
 *
 * - files: history keys of saved files (the URL path, like the old extension's records)
 * - posts: post id → updatedDatetime of posts whose every selected file was saved ("only new" mode)
 */

const FILES_KEY = 'pfd.history.files';
const POSTS_KEY = 'pfd.history.posts';
const FLUSH_DELAY = 3000;

let files: Set<string> | null = null;
let posts: Map<string, string> | null = null;
let loading: Promise<void> | null = null;
let dirty = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

export function loadHistory(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      const storage = getPlatform().storage;
      const [storedFiles, storedPosts] = await Promise.all([
        storage.get<string[]>(FILES_KEY),
        storage.get<Record<string, string>>(POSTS_KEY),
      ]);
      files = new Set(Array.isArray(storedFiles) ? storedFiles : []);
      posts = new Map(storedPosts && typeof storedPosts === 'object' ? Object.entries(storedPosts) : []);
    })();
  }
  return loading;
}

function changed(): void {
  dirty = true;
  [...listeners].forEach((fn) => fn());
  if (!timer) timer = setTimeout(() => void flushHistory(), FLUSH_DELAY);
}

export async function flushHistory(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!dirty || !files || !posts) return;
  dirty = false;
  const storage = getPlatform().storage;
  await Promise.all([storage.set(FILES_KEY, [...files]), storage.set(POSTS_KEY, Object.fromEntries(posts))]);
}

export function onHistoryChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function hasFile(key: string): boolean {
  return files?.has(key) ?? false;
}

export function recordFile(key: string): void {
  if (!files || files.has(key)) return;
  files.add(key);
  changed();
}

/** The post was fully saved at this version. */
export function recordPost(postId: string, updated: string): void {
  if (!posts || posts.get(postId) === updated) return;
  posts.set(postId, updated);
  changed();
}

/** Saved before and not edited since. */
export function isPostDone(postId: string, updated: string): boolean {
  return posts?.get(postId) === updated;
}

export function historyStats(): { files: number; posts: number } {
  return { files: files?.size ?? 0, posts: posts?.size ?? 0 };
}

export async function clearHistory(): Promise<void> {
  await loadHistory();
  files!.clear();
  posts!.clear();
  changed();
  await flushHistory();
}

export interface HistoryExport {
  format: 'pfd-history';
  version: 1;
  files: string[];
  posts: Record<string, string>;
}

export async function exportHistory(): Promise<HistoryExport> {
  await loadHistory();
  return { format: 'pfd-history', version: 1, files: [...files!], posts: Object.fromEntries(posts!) };
}

/**
 * Accepts our own export and the old extension's record export (`[{ url: "images/post/…" }]`).
 * Returns how many new file entries were added.
 */
export async function importHistory(data: unknown): Promise<number> {
  await loadHistory();
  let added = 0;
  const addKey = (key: unknown) => {
    if (typeof key !== 'string' || !key) return;
    const clean = key.replace(/^https?:\/\/[^/]+\//, '');
    if (!files!.has(clean)) {
      files!.add(clean);
      added++;
    }
  };
  if (Array.isArray(data)) {
    data.forEach((item) => addKey((item as { url?: unknown })?.url));
  } else if (data && typeof data === 'object' && (data as HistoryExport).format === 'pfd-history') {
    const value = data as HistoryExport;
    value.files?.forEach(addKey);
    for (const [id, updated] of Object.entries(value.posts ?? {})) if (typeof updated === 'string') posts!.set(id, updated);
  } else {
    throw new Error('unknown history format');
  }
  changed();
  await flushHistory();
  return added;
}

/** For tests. */
export function resetHistoryForTests(): void {
  files = null;
  posts = null;
  loading = null;
  dirty = false;
  if (timer) clearTimeout(timer);
  timer = null;
}
