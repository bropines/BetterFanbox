import { unzipSync } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearPostCache } from '../src/api/cache';
import type { FanboxApi } from '../src/api/fanbox';
import type { PostBody, PostListItem } from '../src/api/types';
import { memoryPlatform, setPlatform } from '../src/platform';
import type { DownloadRequest } from '../src/platform/types';
import { OPEN_FILE_FILTER, OPEN_POST_FILTER } from '../src/services/filters';
import { hasFile, resetHistoryForTests } from '../src/services/history';
import { Job, type JobEnv, type JobState } from '../src/services/job';
import { ALL_POSTS } from '../src/services/scope';
import { DEFAULT_FILE_TEMPLATE, DEFAULT_IMAGE_TEMPLATE } from '../src/services/naming';

const user = { userId: '1', name: 'Artist', iconUrl: '' };

function listItem(id: string, extra: Partial<PostListItem> = {}): PostListItem {
  return {
    id,
    title: `Post ${id}`,
    feeRequired: 0,
    publishedDatetime: `2026-0${id}-15T12:00:00+09:00`,
    updatedDatetime: `2026-0${id}-15T12:00:00+09:00`,
    tags: [],
    commentCount: 0,
    isRestricted: false,
    user,
    creatorId: 'artist',
    hasAdultContent: false,
    cover: null,
    ...extra,
  };
}

function postBody(item: PostListItem): PostBody {
  const image = (name: string) => ({
    id: name,
    extension: 'png',
    width: 1,
    height: 1,
    originalUrl: `https://downloads.fanbox.cc/images/post/${item.id}/${name}.png`,
    thumbnailUrl: `https://downloads.fanbox.cc/images/post/${item.id}/w/1200/${name}.jpeg`,
  });
  const { cover: _cover, ...rest } = item;
  return { ...rest, coverImageUrl: null, type: 'image', body: { text: 'hi', images: [image(`img${item.id}`)] } } as unknown as PostBody;
}

/** Two list pages, newest first: 3, 2 (restricted, has a cover) | 1. */
function fakeApi() {
  const pages: Record<string, PostListItem[]> = {
    page1: [listItem('3'), listItem('2', { isRestricted: true, feeRequired: 1000, cover: { type: 'cover_image', url: 'https://pixiv.pximg.net/c/cover2.jpeg' } })],
    page2: [listItem('1')],
  };
  const calls = { lists: [] as string[], posts: [] as string[] };
  const api = {
    creatorListUrls: async () => ['page1', 'page2'],
    creatorList: async (url: string) => (calls.lists.push(url), pages[url]!),
    post: async (id: string) => {
      calls.posts.push(id);
      return postBody(Object.values(pages).flat().find((p) => p.id === id)!);
    },
    comments: async () => [],
  };
  return { api: api as unknown as FanboxApi, calls };
}

function env(api: FanboxApi, overrides: Partial<JobEnv> = {}): JobEnv {
  return {
    api,
    postFilter: OPEN_POST_FILTER,
    parse: { imageSize: 'original', cover: true, links: false, text: false, fileFilter: OPEN_FILE_FILTER },
    naming: { image: DEFAULT_IMAGE_TEMPLATE, file: DEFAULT_FILE_TEMPLATE, options: { dateFormat: 'YYYY-MM-DD', zeroPadding: false, zeroPaddingLength: 3, pvaStyle: 'en' } },
    text: null,
    comments: false,
    dedup: true,
    recordHistory: true,
    onlyNew: false,
    mode: 'files',
    archive: { name: 'task', stream: false, partBytes: 1024 * 1024 * 1024, handle: null },
    zipPerPost: false,
    queue: { concurrency: () => 2, interval: () => 0, conflict: () => 'uniquify' },
    ...overrides,
  };
}

function runToEnd(job: Job): Promise<JobState> {
  return new Promise((resolve) => {
    job.on('finish', (state) => resolve(state));
    void job.run();
  });
}

describe('job pipeline', () => {
  let saved: string[];

  beforeEach(async () => {
    saved = [];
    setPlatform(memoryPlatform({ download: async (r: DownloadRequest) => (saved.push(r.filename), { ok: true, bytes: 100 }) }));
    resetHistoryForTests();
    await clearPostCache();
  });

  it('downloads a creator without opening restricted posts', async () => {
    const { api, calls } = fakeApi();
    const state = await runToEnd(new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api)));
    expect(state.phase).toBe('done');
    // post.info only for the posts the viewer can open
    expect(calls.posts.sort()).toEqual(['1', '3']);
    expect(state.posts.skippedRestricted).toBe(1);
    expect(saved).toHaveLength(3);
    expect(saved.filter((f) => f.includes('Post 2/'))).toHaveLength(1); // the cover of the restricted post
    expect(saved).toContain('fanbox/Artist/2026-03-15-Post 3/1.png');
  });

  it('second run with "only new" reads one list page and no posts', async () => {
    const first = fakeApi();
    await runToEnd(new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(first.api)));
    saved = [];
    const second = fakeApi();
    const state = await runToEnd(new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(second.api, { onlyNew: true })));
    expect(second.calls.lists).toEqual(['page1']);
    expect(second.calls.posts).toEqual([]);
    expect(saved).toEqual([]);
    expect(state.files.total).toBe(0);
  });

  it('a second full run skips saved files and reads posts from the cache', async () => {
    const first = fakeApi();
    await runToEnd(new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(first.api)));
    saved = [];
    const second = fakeApi();
    const state = await runToEnd(new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(second.api)));
    expect(second.calls.posts).toEqual([]);
    expect(state.posts.fromCache).toBe(2);
    expect(saved).toEqual([]);
    expect(state.files.skipped).toBe(3);
  });

  it('applies the post filter before any post request', async () => {
    const { api, calls } = fakeApi();
    await runToEnd(new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api, { postFilter: { ...OPEN_POST_FILTER, idMode: '>', id: 2 } })));
    expect(calls.posts).toEqual(['3']);
  });

  it('archive mode puts every file into one ZIP and records history once it is saved', async () => {
    const zips: Array<{ name: string; blob: Blob }> = [];
    setPlatform(
      memoryPlatform({
        fetchBlob: async (url: string) => new Blob([`data of ${url}`]),
        download: async (r: DownloadRequest) => (zips.push({ name: r.filename, blob: r.blob! }), { ok: true }),
      }),
    );
    const { api } = fakeApi();
    const state = await runToEnd(new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api, { mode: 'zip' })));
    expect(state.phase).toBe('done');
    expect(zips.map((z) => z.name)).toEqual(['task.zip']);
    const entries = Object.keys(unzipSync(new Uint8Array(await zips[0]!.blob.arrayBuffer())));
    expect(entries).toHaveLength(3);
    expect(entries).toContain('Artist/2026-03-15-Post 3/1.png');
    expect(hasFile('images/post/3/img3.png')).toBe(true);
  });

  it('collect mode reads only the list pages, then the picked posts', async () => {
    const { api, calls } = fakeApi();
    const job = new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api, { mode: 'collect' }));
    await job.run();
    expect(job.state.phase).toBe('ready');
    expect(calls.lists).toEqual(['page1', 'page2']);
    expect(calls.posts).toEqual([]);
    expect(job.state.crawl).toMatchObject({ pages: 2, pagesTotal: 2 });
    expect(job.listed.map((p) => [p.id, p.files, p.restricted])).toEqual([['3', null, false], ['2', null, true], ['1', null, false]]);
    expect(saved).toEqual([]);
    const done = new Promise<JobState>((resolve) => job.on('finish', resolve));
    expect(await job.startDownloads('files')).toBe(true);
    const state = await done;
    expect(state.phase).toBe('done');
    expect(saved).toHaveLength(3);
  });

  it('archive parts: a new part starts once the size is reached', async () => {
    const zips: string[] = [];
    setPlatform(
      memoryPlatform({
        fetchBlob: async () => new Blob([new Uint8Array(600)]),
        download: async (r: DownloadRequest) => (zips.push(r.filename), { ok: true }),
      }),
    );
    const { api } = fakeApi();
    await runToEnd(new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api, { mode: 'zip', archive: { name: 'task', stream: false, partBytes: 1000, handle: null } })));
    expect(zips.length).toBeGreaterThan(1);
    expect(zips[0]).toBe('task (part 1).zip');
  });

  it('keeps files that failed and can run just those again', async () => {
    let fail = true;
    setPlatform(
      memoryPlatform({
        download: async (r: DownloadRequest) =>
          fail && r.filename.endsWith('/1.png') ? { ok: false, error: 'boom' } : (saved.push(r.filename), { ok: true }),
      }),
    );
    const { api } = fakeApi();
    const queue = { concurrency: () => 2, interval: () => 0, conflict: () => 'uniquify' as const, maxAttempts: 1 };
    const first = new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api, { queue }));
    const state = await runToEnd(first);
    expect(state.files.failed).toBeGreaterThan(0);
    expect(first.failedItems.map((f) => f.error)).toContain('boom');
    fail = false;
    saved = [];
    const retry = new Job({ kind: 'items', items: first.failedItems.map((f) => f.item) }, 'retry', env(api, { queue }));
    const again = await runToEnd(retry);
    expect(again.files.done).toBe(first.failedItems.length);
    expect(saved).toEqual(first.failedItems.map((f) => f.item.filename));
  });

  it('a date range stops paging once the pages are older than the range', async () => {
    const { api, calls } = fakeApi();
    const scope = { ...ALL_POSTS, dateFrom: Date.parse('2026-03-01T00:00:00+09:00') };
    await runToEnd(new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api, { scope })));
    expect(calls.lists).toEqual(['page1']);
    expect(calls.posts).toEqual(['3']);
  });

  it('the newest-N limit stops the crawl after N posts', async () => {
    const { api, calls } = fakeApi();
    const state = await runToEnd(new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api, { scope: { ...ALL_POSTS, limit: 1 } })));
    expect(calls.lists).toEqual(['page1']);
    expect(calls.posts).toEqual(['3']);
    expect(state.files.done).toBe(1);
  });

  it('a pinned old post at the top does not count among the newest N', async () => {
    const pinned = listItem('1', { id: '9', title: 'Pinned', isPinned: true });
    const pages: Record<string, PostListItem[]> = { page1: [pinned, listItem('3'), listItem('2')] };
    const api = {
      creatorListUrls: async () => ['page1'],
      creatorList: async (url: string) => pages[url]!,
    } as unknown as FanboxApi;
    const job = new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api, { mode: 'collect', scope: { ...ALL_POSTS, limit: 2 } }));
    await job.run();
    expect(job.listed.map((p) => p.id)).toEqual(['3', '2']);
  });

  it('a pinned post that is also new still counts', async () => {
    const pinned = listItem('4', { isPinned: true });
    const api = {
      creatorListUrls: async () => ['page1'],
      creatorList: async () => [pinned, listItem('3'), listItem('2')],
    } as unknown as FanboxApi;
    const job = new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api, { mode: 'collect', scope: { ...ALL_POSTS, limit: 2 } }));
    await job.run();
    expect(job.listed.map((p) => p.id)).toEqual(['4', '3']);
  });

  it('an ID range skips posts outside it without reading them', async () => {
    const { api, calls } = fakeApi();
    await runToEnd(new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api, { scope: { ...ALL_POSTS, idFrom: 1, idTo: 2 } })));
    expect(calls.posts).toEqual(['1']);
  });

  it('listed posts can be left out before downloading', async () => {
    const { api } = fakeApi();
    const job = new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api, { mode: 'collect' }));
    await job.run();
    expect(job.listed.map((p) => p.id)).toEqual(['3', '2', '1']);
    job.setIncluded(['3'], false);
    expect(job.listed.find((p) => p.id === '3')?.included).toBe(false);
    expect(job.listedExport().some((p) => p.id === '3')).toBe(false);
    const done = new Promise<JobState>((resolve) => job.on('finish', resolve));
    expect(await job.startDownloads('files')).toBe(true);
    await done;
    expect(saved).toHaveLength(2);
    expect(saved.some((f) => f.includes('Post 3'))).toBe(false);
  });

  it('a kept list opens again without list requests, and progress counts the posts read', async () => {
    const first = fakeApi();
    const job = new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(first.api, { mode: 'collect' }));
    await job.run();
    const { items } = job.pendingList;
    const again = fakeApi();
    const restored = new Job({ kind: 'listed', items }, 'test', env(again.api, { mode: 'collect' }));
    await restored.run();
    expect(again.calls.lists).toEqual([]);
    expect(restored.listed).toHaveLength(3);
    const done = new Promise<JobState>((resolve) => restored.on('finish', resolve));
    await restored.startDownloads('files');
    const state = await done;
    expect(state.crawl).toMatchObject({ read: 3, toRead: 3 });
    expect(again.calls.posts.sort()).toEqual(['1', '3']);
  });

  it('nothing picked: downloading does not start', async () => {
    const { api } = fakeApi();
    const job = new Job({ kind: 'creator', creatorId: 'artist' }, 'test', env(api, { mode: 'collect' }));
    await job.run();
    job.setIncluded(['1', '2', '3'], false);
    expect(await job.startDownloads('files')).toBe(false);
    expect(job.state.phase).toBe('ready');
  });
});
