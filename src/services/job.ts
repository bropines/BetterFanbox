import { getCachedPost, cachePost } from '../api/cache';
import type { FanboxApi } from '../api/fanbox';
import { ApiError } from '../api/gate';
import type { CommentData, PostBody, PostListItem } from '../api/types';
import { t } from '../i18n';
import { getPlatform } from '../platform';
import { Emitter } from '../utils/emitter';
import { ArchiveWriter, pickArchiveFile, type EntryMeta } from './archive';
import { postSkipReason, type PostFilter } from './filters';
import { ALL_POSTS, outOfScope, pastScope, type CrawlScope } from './scope';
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
  | { kind: 'tag'; creatorId: string; tag: string }
  /** Files left over from another task (retrying failed ones): no crawl. */
  | { kind: 'items'; items: DownloadItem[] };

export interface JobEnv {
  api: FanboxApi;
  postFilter: PostFilter;
  /** Date or ID range, or the newest N posts (lists only; a post or a selection ignores it). */
  scope?: CrawlScope;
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
  /**
   * zip: everything into one archive; files: into folders; collect: only list the files, the
   * user picks zip or files afterwards.
   */
  mode: DownloadMode;
  archive: ArchiveEnv;
  /** One ZIP per post (platforms without folders), in files mode. */
  zipPerPost: boolean;
  queue: Omit<QueueOptions, 'skip'>;
  /** Called with each file's size once saved (daily limit). */
  onBytes?: (bytes: number) => void;
}

export type DownloadMode = 'zip' | 'files' | 'collect';

export interface ArchiveEnv {
  /** Archive name without .zip. */
  name: string;
  /** Ask where to save and stream into that file (Chrome, Edge). */
  stream: boolean;
  /** Size of one part when the archive is built in memory. */
  partBytes: number;
  /** A file already picked (inside the click that started the task). */
  handle?: FileSystemFileHandle | null;
}

export type JobPhase = 'crawling' | 'ready' | 'downloading' | 'paused' | 'held' | 'packing' | 'done' | 'stopped';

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
  /** Files of the post inside the archive that is not on disk yet (signed, see onFinish). */
  uncommitted: number;
}

interface PostGroup {
  post: PostBody;
  items: DownloadItem[];
}

/** A listed post as the panel shows it before downloading (collect mode). */
export interface ListedPost {
  id: string;
  title: string;
  date: string;
  creator: string;
  files: number;
  included: boolean;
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
  /** Files that failed after every attempt, for "retry failed" and the error list. */
  readonly failedItems: Array<{ item: DownloadItem; error: string }> = [];
  readonly queue: DownloadQueue;
  private readonly controller = new AbortController();
  private readonly tracks = new Map<string, PostTrack>();
  private readonly taskDate = new Date();
  private finished = false;
  private closing = false;
  private mode: 'zip' | 'files' | null;
  private writer: ArchiveWriter | null = null;
  /** Posts listed in collect mode, queued once the user picks how to save. */
  private collected: PostGroup[] = [];
  /** Posts left out of the listed ones by the user. */
  private readonly excluded = new Set<string>();
  /** Posts taken from the current list (for the newest-N limit). */
  private taken = 0;

  constructor(
    readonly source: JobSource,
    readonly label: string,
    private readonly env: JobEnv,
  ) {
    super();
    this.mode = env.mode === 'collect' ? null : env.mode;
    this.queue = new DownloadQueue({
      ...env.queue,
      skip: (item) => !!(env.dedup && item.key && hasFile(item.key)),
      archive: () => this.writer,
    });
    this.queue.on('start', (item) => {
      this.state.current = item.filename;
      this.changed();
    });
    this.queue.on('finish', ({ item, outcome, bytes, error, archived }) => this.onFinish(item, outcome, bytes, error, archived));
    this.queue.on('idle', () => this.checkDone());
  }

  /** How files are saved: null until the user picks (collect mode). */
  get downloadMode(): 'zip' | 'files' | null {
    return this.mode;
  }

  /** The posts listed so far (collect mode), newest first as found. */
  get listed(): ListedPost[] {
    return this.collected.map(({ post, items }) => ({
      id: post.id,
      title: post.title,
      date: post.publishedDatetime ?? '',
      creator: post.creatorId ?? '',
      files: items.length,
      included: !this.excluded.has(post.id),
    }));
  }

  /** Includes or leaves out a listed post before downloading. */
  setIncluded(postIds: string[], included: boolean): void {
    if (this.mode) return;
    for (const id of postIds) {
      const group = this.collected.find((g) => g.post.id === id);
      if (!group || this.excluded.has(id) === !included) continue;
      if (included) this.excluded.delete(id);
      else this.excluded.add(id);
      this.state.files.total += included ? group.items.length : -group.items.length;
    }
    this.changed();
  }

  /** Every listed file with its address, for "save the list". */
  listedFiles(): Array<{ postId: string; title: string; filename: string; url: string | null }> {
    return this.collected
      .filter((g) => !this.excluded.has(g.post.id))
      .flatMap(({ post, items }) => items.map((i) => ({ postId: post.id, title: post.title, filename: i.filename, url: i.url ?? null })));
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
    this.log('info', t('job.started', { label: this.label }));
    if (this.mode === 'zip' && !(await this.openArchive())) return;
    if (this.mode) {
      this.state.phase = 'crawling';
      this.queue.start();
    }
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
    if (!this.mode && this.state.files.total > 0) this.state.phase = 'ready';
    this.changed();
    this.checkDone();
  }

  /**
   * Starts (or continues) downloading. In collect mode the first call picks how to save; for an
   * archive it may ask where to save, so call it from a click. Resolves false when the user closed
   * that dialog.
   */
  async startDownloads(mode?: 'zip' | 'files'): Promise<boolean> {
    if (this.finished || this.closing) return false;
    if (!this.mode) {
      const chosen = mode ?? 'zip';
      const groups = this.collected.filter((g) => !this.excluded.has(g.post.id));
      if (!groups.length) return false;
      if (chosen === 'zip' && !(await this.openArchive())) return false;
      this.mode = chosen;
      this.collected = [];
      for (const group of groups) this.queueGroup(group, true);
    }
    this.state.phase = this.state.crawlDone ? 'downloading' : 'crawling';
    this.state.holdReason = null;
    this.queue.start();
    this.changed();
    this.checkDone();
    return true;
  }

  /** Opens the task archive: asks where to save when streaming is on. False: the user cancelled. */
  private async openArchive(): Promise<boolean> {
    const env = this.env.archive;
    let handle = env.handle ?? null;
    if (env.handle === undefined && env.stream) {
      const picked = await pickArchiveFile(env.name);
      if (picked === 'cancel') {
        this.log('warn', t('job.archiveCancelled'));
        if (this.state.phase === 'crawling' && !this.state.crawlDone) this.stop();
        return false;
      }
      handle = picked === 'unavailable' ? null : picked;
    }
    const platform = getPlatform();
    const writer = new ArchiveWriter({
      name: env.name,
      handle,
      partBytes: env.partBytes,
      save: async (blob, filename) => {
        const result = await platform.download({ blob, filename, conflict: 'uniquify' });
        if (result.ok) this.log('success', t('job.archiveSaved', { name: filename }));
        else this.log('error', t('job.archiveFailed', { error: result.error ?? '' }));
        return result.ok;
      },
      onCommit: (entries) => this.onCommit(entries),
    });
    try {
      await writer.open();
    } catch (error) {
      this.log('error', t('job.archiveFailed', { error: String((error as Error)?.message ?? error) }));
      if (!this.state.crawlDone) this.stop();
      return false;
    }
    this.writer = writer;
    this.log('info', t(handle ? 'job.archiveStream' : 'job.archiveParts', { name: env.name }));
    return true;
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
    void this.writer?.abort();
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
    if (!this.mode) return;
    if (this.queue.pending === 0 && this.queue.busy === 0) {
      if (this.state.files.total === 0) this.log('warn', t('job.nothing'));
      if (this.writer) void this.closeArchive();
      else this.finish('done');
    } else if (this.queue.isRunning) {
      this.state.phase = 'downloading';
      this.changed();
    }
  }

  /** Writes the end of the archive (or its last part), then finishes. */
  private async closeArchive(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    this.state.phase = 'packing';
    this.state.current = '';
    this.log('info', t('job.packing'));
    this.changed();
    try {
      await this.writer!.close();
    } catch (error) {
      this.log('error', t('job.archiveFailed', { error: String((error as Error)?.message ?? error) }));
    }
    this.finish('done');
  }

  /** Files whose archive (or part) is now on disk: record them in the history. */
  private onCommit(entries: EntryMeta[]): void {
    for (const entry of entries) {
      if (this.env.recordHistory && entry.key) recordFile(entry.key);
      const track = this.tracks.get(entry.postId);
      if (!track) continue;
      track.uncommitted--;
      this.settleTrack(entry.postId, track);
    }
  }

  private settleTrack(postId: string, track: PostTrack): void {
    if (track.left > 0 || track.uncommitted > 0) return;
    this.tracks.delete(postId);
    if (!track.failed && this.env.recordHistory && track.updated) recordPost(postId, track.updated);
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
      case 'items': {
        const byPost = new Map<string, DownloadItem[]>();
        for (const item of source.items) byPost.set(item.postId, [...(byPost.get(item.postId) ?? []), item]);
        for (const [postId, items] of byPost) {
          // No post body here: a stand-in with an empty update time, so no post is marked finished
          const post = { id: postId, title: items[0]!.filename.split('/').slice(-2, -1)[0] ?? postId, updatedDatetime: '' } as PostBody;
          if (this.mode) this.queueGroup({ post, items }, false, true);
          else {
            this.collected.push({ post, items });
            this.state.files.total += items.length;
          }
        }
        break;
      }
      case 'supporting': {
        let next: string | null = null;
        do {
          const page = await api.supporting(next, signal);
          const { allKnown, stop } = await this.handleItems(page.items);
          next = page.nextUrl;
          if (stop || (this.env.onlyNew && allKnown)) break;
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
          const { stop } = await this.handleItems(page.items);
          next = page.nextUrl;
          if (stop) break;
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
    // The newest-N limit counts per creator
    this.taken = 0;
    for (const url of urls) {
      if (this.signal.aborted) return;
      const items = await api.creatorList(url, this.signal);
      const { allKnown, stop } = await this.handleItems(items);
      // Lists are newest first: a page where everything is known means the rest is known too
      if (stop || (this.env.onlyNew && allKnown)) break;
    }
  }

  /**
   * allKnown: every post on the page was already saved (for "only new"). stop: the range or the
   * newest-N limit is used up, so the next pages are not needed.
   */
  private async handleItems(items: PostListItem[]): Promise<{ allKnown: boolean; stop: boolean }> {
    const scope = this.env.scope ?? ALL_POSTS;
    let known = 0;
    for (const item of items) {
      if (this.signal.aborted) return { allKnown: false, stop: true };
      if (scope.limit && this.taken >= scope.limit) return { allKnown: false, stop: true };
      this.state.posts.seen++;
      if (outOfScope(scope, item) || postSkipReason(this.env.postFilter, item)) {
        this.state.posts.skippedFilter++;
        continue;
      }
      this.taken++;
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
    return {
      allKnown: items.length > 0 && known === items.length,
      stop: (!!scope.limit && this.taken >= scope.limit) || pastScope(scope, items),
    };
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
    const group = { post, items };
    if (this.mode) this.queueGroup(group);
    else {
      this.collected.push(group);
      this.state.files.total += items.length;
      this.log('info', t('job.postListed', { title: post.title, count: items.length }));
      this.changed();
    }
  }

  /** listed: the files were already counted when the post was listed (collect mode). */
  private queueGroup({ post, items }: PostGroup, listed = false, ready = false): void {
    let queued = items;
    if (!ready && this.mode === 'files' && this.env.zipPerPost && items.length > 1) {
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

    this.tracks.set(post.id, { updated: post.updatedDatetime, left: queued.length, failed: false, uncommitted: 0 });
    this.state.files.total += listed ? queued.length - items.length : queued.length;
    if (!listed) this.log('info', t('job.postQueued', { title: post.title, count: queued.length }));
    this.changed();
    this.queue.add(queued);
  }

  private onFinish(item: DownloadItem, outcome: ItemOutcome, bytes: number | undefined, error: string | undefined, archived?: boolean): void {
    const files = this.state.files;
    if (outcome === 'done') {
      files.done++;
      if (bytes) {
        files.bytes += bytes;
        this.env.onBytes?.(bytes);
      }
      // Archived files are recorded once their archive is on disk (onCommit)
      if (this.env.recordHistory && item.key && !archived) recordFile(item.key);
    } else if (outcome === 'skipped') files.skipped++;
    else if (outcome === 'failed') {
      files.failed++;
      this.failedItems.push({ item, error: error ?? '' });
      this.log('error', t('job.fileFailed', { name: item.filename.split('/').pop() ?? item.filename, error: error ?? '' }));
    }

    const track = this.tracks.get(item.postId);
    if (track && outcome !== 'canceled') {
      track.left--;
      if (outcome === 'failed') track.failed = true;
      // A part can be saved (and committed) before this event arrives, so the count may dip below 0
      if (archived) track.uncommitted++;
      this.settleTrack(item.postId, track);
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
