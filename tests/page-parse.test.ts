import { describe, expect, it } from 'vitest';
import type { PostBody } from '../src/api/types';
import { pageFromUrl } from '../src/core/page';
import { DEFAULT_PARSE, parsePost } from '../src/services/parse';
import { OPEN_FILE_FILTER } from '../src/services/filters';

describe('pageFromUrl', () => {
  it.each([
    ['https://www.fanbox.cc/', { kind: 'home' }],
    ['https://www.fanbox.cc/home/supporting', { kind: 'supporting' }],
    ['https://www.fanbox.cc/creators/supporting', { kind: 'supporting' }],
    ['https://www.fanbox.cc/creators/following', { kind: 'following' }],
    ['https://www.fanbox.cc/@official', { kind: 'creator', creatorId: 'official' }],
    ['https://www.fanbox.cc/@official/posts', { kind: 'posts', creatorId: 'official' }],
    ['https://www.fanbox.cc/@official/posts/996286', { kind: 'post', creatorId: 'official', postId: '996286' }],
    ['https://www.fanbox.cc/@official/tags/%E7%94%BB', { kind: 'tag', creatorId: 'official', tag: '画' }],
    ['https://kyomoneko.fanbox.cc/', { kind: 'creator', creatorId: 'kyomoneko' }],
    ['https://kyomoneko.fanbox.cc/posts/904593?x=1', { kind: 'post', creatorId: 'kyomoneko', postId: '904593' }],
    ['https://kyomoneko.fanbox.cc/shop', { kind: 'other', creatorId: 'kyomoneko' }],
    ['https://www.fanbox.cc/messages', { kind: 'other' }],
  ])('%s', (url, expected) => {
    expect(pageFromUrl(url)).toMatchObject(expected);
  });
});

const base = {
  id: '1',
  title: 'T',
  feeRequired: 0,
  publishedDatetime: '2024-01-01T00:00:00+09:00',
  updatedDatetime: '2024-01-01T00:00:00+09:00',
  tags: [],
  commentCount: 0,
  isRestricted: false,
  user: { userId: '9', name: 'U', iconUrl: '' },
  creatorId: 'u',
  hasAdultContent: false,
  coverImageUrl: 'https://pixiv.pximg.net/c/1200x630_90_a2_g5/fanbox/public/images/post/1/cover/abc.jpeg',
};

const img = (id: string) => ({
  id,
  extension: 'png',
  width: 1,
  height: 1,
  originalUrl: `https://downloads.fanbox.cc/images/post/1/${id}.png`,
  thumbnailUrl: `https://downloads.fanbox.cc/images/post/1/w/1200/${id}.png`,
});

describe('parsePost', () => {
  it('parses an article: images and files in order, text, links, embeds', () => {
    const post = {
      ...base,
      type: 'article',
      body: {
        blocks: [
          { type: 'p', text: 'Hello https://example.com/a' },
          { type: 'p', text: 'second line' },
          { type: 'p', text: '' },
          { type: 'image', imageId: 'i1' },
          { type: 'file', fileId: 'f1' },
          { type: 'image', imageId: 'i2' },
          { type: 'p', text: 'bye', links: [{ offset: 0, length: 3, url: 'https://x.test/' }] },
        ],
        imageMap: { i1: img('i1'), i2: img('i2') },
        fileMap: { f1: { id: 'f1', name: 'pack', extension: 'zip', size: 10, url: 'https://downloads.fanbox.cc/files/post/1/f1.zip' } },
        embedMap: { e: { id: 'e', serviceProvider: 'youtube', contentId: 'vid' } },
        urlEmbedMap: {
          u: { id: 'u', type: 'html', html: '<iframe src="https://drive.google.com/file/d/X/preview?usp=embed_googleplus"></iframe>' },
        },
      },
    } as unknown as PostBody;
    const result = parsePost(post, { ...DEFAULT_PARSE, text: true, links: true, cover: true });
    expect(result.files.map((f) => [f.index, f.name, f.ext])).toEqual([
      [0, 'abc', 'jpeg'],
      [1, 'i1', 'png'],
      [2, 'pack', 'zip'],
      [3, 'i2', 'png'],
    ]);
    expect(result.files[0]!.url).toBe('https://pixiv.pximg.net/fanbox/public/images/post/1/cover/abc.jpeg');
    expect(result.files[1]!.retryUrl).toContain('/w/1200/');
    expect(result.files[1]!.key).toBe('images/post/1/i1.png');
    expect(result.text).toBe('Hello https://example.com/a\nsecond line\n\nbye');
    expect(result.links).toEqual([
      'https://example.com/a',
      'https://x.test/',
      'https://www.youtube.com/watch?v=vid',
      'https://drive.google.com/file/d/X/edit?usp=drive_link',
    ]);
    expect(result.pva).toEqual({ P: 3, V: 0, A: 0 });
  });

  it('keeps indexes stable when the filter drops files', () => {
    const post = { ...base, type: 'image', body: { text: '', images: [img('a'), img('b')] } } as unknown as PostBody;
    const noPng = { ...OPEN_FILE_FILTER, nameNot: ['a'] };
    const result = parsePost(post, { ...DEFAULT_PARSE, fileFilter: noPng });
    expect(result.files.map((f) => [f.index, f.name])).toEqual([[2, 'b']]);
  });

  it('marks restricted posts', () => {
    const post = { ...base, type: 'image', body: null } as unknown as PostBody;
    const result = parsePost(post, { ...DEFAULT_PARSE, cover: true });
    expect(result.restricted).toBe(true);
    expect(result.files).toHaveLength(1);
  });

  it('reads images linked from old entry posts', () => {
    const post = {
      ...base,
      type: 'entry',
      body: { html: '<p>hi<br>there</p><a href="https://downloads.fanbox.cc/images/post/1/zz.jpg"><img></a>' },
    } as unknown as PostBody;
    const result = parsePost(post, { ...DEFAULT_PARSE, text: true });
    expect(result.files.map((f) => f.name)).toEqual(['zz']);
    expect(result.text).toBe('hi\nthere');
  });
});
