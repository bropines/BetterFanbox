import { Idb } from '../utils/idb';
import type { PostBody } from './types';

/**
 * post.info answers kept in this origin's IndexedDB, keyed by post id and checked against the
 * list's `updatedDatetime`: a post that has not changed since we last saw it is not requested again.
 * Comments are not cached (they change without touching the post). Best-effort: a miss costs one request.
 */

interface CachedPost {
  id: string;
  updated: string;
  storedAt: number;
  post: PostBody;
}

const MAX_ENTRIES = 5000;
const db = new Idb('pfd-cache', 1, [{ name: 'posts', keyPath: 'id', indexes: ['storedAt'] }]);
let writes = 0;

export async function getCachedPost(id: string, updated: string): Promise<PostBody | null> {
  try {
    const hit = await db.get<CachedPost>('posts', id);
    return hit && hit.updated === updated ? hit.post : null;
  } catch {
    return null;
  }
}

export async function cachePost(post: PostBody): Promise<void> {
  // Restricted posts have no body; caching them would hide the body after the user upgrades the plan.
  if (!post.body) return;
  try {
    const { comments: _comments, ...rest } = post as PostBody & { comments?: unknown };
    await db.put('posts', { id: post.id, updated: post.updatedDatetime, storedAt: Date.now(), post: rest });
    if (++writes % 200 === 0) {
      const count = await db.count('posts');
      await db.deleteOldest('posts', 'storedAt', count - MAX_ENTRIES);
    }
  } catch {
    // cache is optional
  }
}

export async function clearPostCache(): Promise<void> {
  await db.clear('posts');
}

export async function postCacheSize(): Promise<number> {
  try {
    return await db.count('posts');
  } catch {
    return 0;
  }
}
