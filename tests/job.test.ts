import { beforeEach, describe, expect, it } from 'vitest';
import { clearPostCache } from '../src/api/cache';
import type { FanboxApi } from '../src/api/fanbox';
import type { PostBody, PostListItem } from '../src/api/types';
import { memoryPlatform, setPlatform } from '../src/platform';
import type { DownloadRequest } from '../src/platform/types';
import { OPEN_FILE_FILTER, OPEN_POST_FILTER } from '../src/services/filters';
import { resetHistoryForTests } from '../src/services/history';
import { Job, type JobEnv, type JobState } from '../src/services/job';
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
    autoStart: true,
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
});
