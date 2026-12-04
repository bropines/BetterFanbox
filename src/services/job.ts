import { getCachedPost, cachePost } from '../api/cache';
import type { FanboxApi } from '../api/fanbox';
import { ApiError } from '../api/gate';
import type { CommentData, PostBody, PostListItem } from '../api/types';
import { t } from '../i18n';
import { Emitter } from '../utils/emitter';
import { postSkipReason, type PostFilter } from './filters';
import { hasFile, isPostDone, loadHistory, recordFile, recordPost, flushHistory } from './history';
import { buildFileName, isImageExt, type NamingOptions } from './naming';
import { parsePost, type ParseOptions, type PostResult } from './parse';
import { DownloadQueue, type DownloadItem, type ItemOutcome, type QueueOptions } from './queue';
import { buildHtml, buildText, type TextLabels } from './textExport';

/**
 * One download task: walk a source (a post, a selection, a creator, supported creators, followed
 * creators, a tag), skip what filters and history rule out, read each remaining post (from the
 * cache when it has not changed), and hand its files to the download queue right away, so files
 * download while the crawl goes on. All API traffic goes through the shared gate.
 */

export type JobSource =
  | { kind: 'post'; postId: string }
  | { kind: 'posts'; postIds: string[] }
  | { kind: 'creator'; creatorId: string }
  | { kind: 'supporting' }
  | { kind: 'following' }
  | { kind: 'tag'; creatorId: string; tag: string };

export interface JobEnv {
  api: FanboxApi;
  postFilter: PostFilter;
  parse: ParseOptions;
  naming: { image: string; file: string; options: NamingOptions };
  text: null | { format: 'txt' | 'html'; labels: TextLabels };
  comments: boolean;
  /** Skip files that are in the history. */
  dedup: boolean;
  /** Write saved files and finished posts to the history. */
  recordHistory: boolean;
  /** Skip posts saved before and not edited since; stop paging a creator at the first fully known page. */
  onlyNew: boolean;
  autoStart: boolean;
  /** One ZIP per post (platforms without folders). */
  zipPerPost: boolean;
  queue: Omit<QueueOptions, 'skip'>;
  /** Called with each file's size once saved (daily limit). */
  onBytes?: (bytes: number) => void;
}

export type JobPhase = 'crawling' | 'ready' | 'downloading' | 'paused' | 'held' | 'done' | 'stopped';

export interface ActivityItem {
  id: number;
  time: number;
  level: 'info' | 'success' | 'warn' | 'error';
  text: string;
}

export interface JobState {
  phase: JobPhase;
  crawlDone: boolean;
  posts: { seen: number; read: number; fromCache: number; skippedFilter: number; skippedRestricted: number; skippedKnown: number; failed: number };
  files: { total: number; done: number; skipped: number; failed: number; bytes: number };
  /** Rate-limit pause: when the next API request may go. */
  waitUntil: number;
  holdReason: string | null;
  current: string;
  startedAt: number;
  finishedAt: number;
}

export interface JobEvents extends Record<string, unknown> {
  change: JobState;
  activity: ActivityItem;
  finish: JobState;
}

interface PostTrack {
  updated: string;
  left: number;
  failed: boolean;
}

let activityId = 0;

export class Job extends Emitter<JobEvents> {
  readonly state: JobState = {
    phase: 'crawling',
    crawlDone: false,
    posts: { seen: 0, read: 0, fromCache: 0, skippedFilter: 0, skippedRestricted: 0, skippedKnown: 0, failed: 0 },
    files: { total: 0, done: 0, skipped: 0, failed: 0, bytes: 0 },
    waitUntil: 0,
    holdReason: null,
    current: '',
    startedAt: Date.now(),
    finishedAt: 0,
  };
  readonly activity: ActivityItem[] = [];
  readonly queue: DownloadQueue;
  private readonly controller = new AbortController();
  private readonly tracks = new Map<string, PostTrack>();
  private readonly taskDate = new Date();
  private finished = false;

  constructor(
    readonly source: JobSource,
    readonly label: string,
    private readonly env: JobEnv,
  ) {
    super();
    this.queue = new DownloadQueue({
      ...env.queue,
      skip: (item) => !!(env.dedup && item.key && hasFile(item.key)),
    });
    this.queue.on('start', (item) => {
      this.state.current = item.filename;
      this.changed();
    });
    this.queue.on('finish', ({ item, outcome, bytes, error }) => this.onFinish(item, outcome, bytes, error));
    this.queue.on('idle', () => this.checkDone());
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  private changed(): void {
    this.emit('change', this.state);
  }

  log(level: ActivityItem['level'], text: string): void {
    const item = { id: ++activityId, time: Date.now(), level, text };
    this.activity.push(item);
    if (this.activity.length > 200) this.activity.shift();
    this.emit('activity', item);
  }

  /** The API asked us to wait (shown in the panel). */
  noteWait(ms: number): void {
    this.state.waitUntil = Date.now() + ms;
    this.log('warn', t('job.rateLimited', { seconds: Math.round(ms / 1000) }));
    this.changed();
  }

  async run(): Promise<void> {
    await loadHistory();
    if (this.env.autoStart) {
      this.state.phase = 'crawling';
      this.queue.start();
    }
    this.log('info', t('job.started', { label: this.label }));
    this.changed();
    try {
      await this.crawl();
    } catch (error) {
      if (!this.signal.aborted) this.log('error', t('job.crawlFailed', { error: String((error as Error)?.message ?? error) }));
    }
    this.state.crawlDone = true;
    this.state.current = '';
    if (this.signal.aborted) return;
    const { posts } = this.state;
    this.log(
      'info',
      t('job.crawlDone', { read: posts.read, files: this.state.files.total, skipped: posts.skippedFilter + posts.skippedKnown + posts.skippedRestricted }),
    );
    if (posts.skippedRestricted) this.log('warn', t('job.restricted', { count: posts.skippedRestricted }));
    if (!this.env.autoStart && this.state.files.total > 0) this.state.phase = 'ready';
    this.changed();
    this.checkDone();
  }

  /** Starts (or continues) downloading. */
  startDownloads(): void {
    if (this.finished) return;
    this.state.phase = this.state.crawlDone ? 'downloading' : 'crawling';
    this.state.holdReason = null;
    this.queue.start();
    this.changed();
  }

  pause(): void {
    if (this.finished) return;
    this.queue.pause();
    this.state.phase = 'paused';
    this.changed();
  }

  stop(): void {
    if (this.finished) return;
    this.controller.abort();
    this.queue.stop();
    this.finish('stopped');
  }

  private finish(phase: 'done' | 'stopped'): void {
    if (this.finished) return;
    this.finished = true;
    this.state.phase = phase;
    this.state.finishedAt = Date.now();
    this.state.current = '';
    void flushHistory();
    const f = this.state.files;
    if (phase === 'done') this.log(f.failed ? 'warn' : 'success', t('job.finished', { done: f.done, skipped: f.skipped, failed: f.failed }));
    else this.log('warn', t('job.stopped'));
    this.changed();
    this.emit('finish', this.state);
  }

  private checkDone(): void {
    if (this.finished || !this.state.crawlDone) return;
    if (this.queue.holdReason) {
      this.state.phase = 'held';
      this.state.holdReason = this.queue.holdReason;
      this.changed();
      return;
    }
    if (this.queue.pending === 0 && this.queue.busy === 0) {
      if (this.state.files.total === 0) this.log('warn', t('job.nothing'));
      this.finish('done');
    } else if (this.queue.isRunning) {
      this.state.phase = 'downloading';
      this.changed();
    }
  }

  // ---- crawl ---------------------------------------------------------------------------------

  private async crawl(): Promise<void> {
    const { api } = this.env;
    const signal = this.signal;
    const source = this.source;
    switch (source.kind) {
      case 'post':
        await this.readPost(source.postId, null);
        break;
      case 'posts':
        for (const id of source.postIds) {
          if (signal.aborted) return;
          await this.readPost(id, null);
        }
        break;
      case 'creator':
        await this.crawlCreator(source.creatorId);
        break;
      case 'supporting': {
        let next: string | null = null;
        do {
          const page = await api.supporting(next, signal);
          const allKnown = await this.handleItems(page.items);
          next = page.nextUrl;
          if (this.env.onlyNew && allKnown) break;
        } while (next && !signal.aborted);
        break;
      }
      case 'following': {
        const creators = await api.following(signal);
        this.log('info', t('job.following', { count: creators.length }));
        for (const creator of creators) {
          if (signal.aborted) return;
          this.state.current = creator.user?.name ?? creator.creatorId;
          this.changed();
          await this.crawlCreator(creator.creatorId);
        }
        break;
      }
      case 'tag': {
        const { user } = await api.creator(source.creatorId, signal);
        let next: string | null = null;
        do {
          const page = await api.tagged(user.userId, source.tag, next, signal);
          await this.handleItems(page.items);
          next = page.nextUrl;
        } while (next && !signal.aborted);
        break;
      }
    }
  }

  private async crawlCreator(creatorId: string): Promise<void> {
    const { api } = this.env;
    let urls: string[];
    try {
      urls = await api.creatorListUrls(creatorId, this.signal);
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'aborted') throw error;
      this.log('error', t('job.creatorFailed', { creator: creatorId, error: String((error as Error).message) }));
      return;
    }
    for (const url of urls) {
      if (this.signal.aborted) return;
      const items = await api.creatorList(url, this.signal);
      const allKnown = await this.handleItems(items);
      // Lists are newest first: a page where everything is known means the rest is known too
      if (this.env.onlyNew && allKnown) break;
    }
  }

  /** Returns true when every post on the page was already saved (for "only new"). */
  private async handleItems(items: PostListItem[]): Promise<boolean> {
    let known = 0;
    for (const item of items) {
      if (this.signal.aborted) return false;
      this.state.posts.seen++;
      if (postSkipReason(this.env.postFilter, item)) {
        this.state.posts.skippedFilter++;
        continue;
      }
      if (this.env.onlyNew && isPostDone(item.id, item.updatedDatetime)) {
        this.state.posts.skippedKnown++;
        known++;
        continue;
      }
      if (item.isRestricted) {
        // post.info would return no body: do not spend a request on it
        this.state.posts.skippedRestricted++;
        if (this.env.parse.cover && item.cover?.url) this.enqueuePost(restrictedStub(item), undefined);
        continue;
      }
      await this.readPost(item.id, item.updatedDatetime);
    }
    this.changed();
    return items.length > 0 && known === items.length;
  }

  private async readPost(postId: string, updated: string | null): Promise<void> {
    const { api } = this.env;
    let post: PostBody | null = updated ? await getCachedPost(postId, updated) : null;
    try {
      if (post) this.state.posts.fromCache++;
      else {
        post = await api.post(postId, this.signal);
        void cachePost(post);
      }
      this.state.posts.read++;
      this.state.current = post.title;
      this.changed();
      if (!updated && this.env.onlyNew && isPostDone(post.id, post.updatedDatetime)) {
        this.state.posts.skippedKnown++;
        return;
      }
      let comments: CommentData[] | undefined;
      if (this.env.comments && post.commentCount > 0) {
        try {
          comments = await api.comments(post.id, this.signal);
        } catch (error) {
          if (error instanceof ApiError && error.kind === 'aborted') throw error;
          this.log('warn', t('job.commentsFailed', { title: post.title }));
        }
      }
      this.enqueuePost(post, comments);
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'aborted') throw error;
      this.state.posts.failed++;
      const kind = error instanceof ApiError ? error.kind : 'other';
      this.log('error', t(kind === 'gone' ? 'job.postGone' : kind === 'forbidden' ? 'job.postForbidden' : 'job.postFailed', { id: postId, error: String((error as Error)?.message ?? error) }));
    }
  }

  // ---- files ---------------------------------------------------------------------------------

  private nameFor(result: PostResult, file: { name: string; ext: string; index: number }): string {
    const { meta } = result;
    const template = isImageExt(file.ext) ? this.env.naming.image : this.env.naming.file;
    return buildFileName(
      template,
      {
        postId: meta.postId,
        title: meta.title,
        name: file.name,
        ext: file.ext,
        index: file.index,
        tags: meta.tags,
        date: meta.date,
        taskDate: this.taskDate,
        fee: meta.fee,
        user: meta.user,
        creatorId: meta.creatorId,
        uid: meta.uid,
        pva: result.pva,
      },
      this.env.naming.options,
    );
  }

  private enqueuePost(post: PostBody, comments: CommentData[] | undefined): void {
    const result = parsePost(post, this.env.parse);
    const items: DownloadItem[] = [];
    const saved = new Map<string, string>();
    for (const file of result.files) {
      const filename = this.nameFor(result, file);
      saved.set(file.key, filename);
      items.push({
        id: `${post.id}:${file.key}`,
        postId: post.id,
        filename,
        url: file.url,
        ...(file.retryUrl ? { retryUrl: file.retryUrl } : {}),
        key: file.key,
        ...(file.size ? { size: file.size } : {}),
      });
    }

    const text = this.env.text;
    if (text && (result.text || result.links.length || comments?.length || (text.format === 'html' && !result.restricted))) {
      const ext = text.format;
      const filename = this.nameFor(result, { name: result.links.length ? `links-${post.id}` : post.id, ext, index: 0 });
      const content =
        ext === 'html' ? buildHtml(post, result, comments, text.labels, filename, saved) : buildText(result, comments, text.labels);
      items.push({
        id: `${post.id}:text`,
        postId: post.id,
        filename,
        key: `text/${post.id}/${post.updatedDatetime}.${ext}`,
        text: { content, mime: ext === 'html' ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8' },
      });
    }

    if (!items.length) return;
    let queued = items;
    if (this.env.zipPerPost && items.length > 1) {
      const folder = commonFolder(items.map((i) => i.filename)) || post.id;
      queued = [
        {
          id: `${post.id}:zip`,
          postId: post.id,
          filename: `${folder}.zip`,
          key: `zip/${post.id}/${post.updatedDatetime}`,
          zip: items.map((i) => ({
            path: i.filename.slice(folder.length).replace(/^\//, '') || i.filename,
            ...(i.url ? { url: i.url } : {}),
            ...(i.text ? { text: i.text.content } : {}),
          })),
        },
      ];
    }

    this.tracks.set(post.id, { updated: post.updatedDatetime, left: queued.length, failed: false });
    this.state.files.total += queued.length;
    this.log('info', t('job.postQueued', { title: post.title, count: queued.length }));
    this.changed();
    this.queue.add(queued);
  }

  private onFinish(item: DownloadItem, outcome: ItemOutcome, bytes: number | undefined, error: string | undefined): void {
    const files = this.state.files;
    if (outcome === 'done') {
      files.done++;
      if (bytes) {
        files.bytes += bytes;
        this.env.onBytes?.(bytes);
      }
      if (this.env.recordHistory && item.key) recordFile(item.key);
    } else if (outcome === 'skipped') files.skipped++;
    else if (outcome === 'failed') {
      files.failed++;
      this.log('error', t('job.fileFailed', { name: item.filename.split('/').pop() ?? item.filename, error: error ?? '' }));
    }

    const track = this.tracks.get(item.postId);
    if (track && outcome !== 'canceled') {
      track.left--;
      if (outcome === 'failed') track.failed = true;
      if (track.left === 0) {
        this.tracks.delete(item.postId);
        if (!track.failed && this.env.recordHistory) recordPost(item.postId, track.updated);
      }
    }
    this.changed();
    this.checkDone();
  }
}

/** A restricted list item as a body-less post, so its cover can still be saved. */
function restrictedStub(item: PostListItem): PostBody {
  return { ...item, type: 'image', body: null, coverImageUrl: item.cover?.url ?? null } as unknown as PostBody;
}

function commonFolder(paths: string[]): string {
  const split = paths.map((p) => p.split('/').slice(0, -1));
  const first = split[0] ?? [];
  let n = 0;
  while (n < first.length && split.every((s) => s[n] === first[n])) n++;
  return first.slice(0, n).join('/');
}
