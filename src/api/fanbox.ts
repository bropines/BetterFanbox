import { ApiError, RequestGate, classifyStatus, parseRetryAfter, type GateOptions } from './gate';
import type { CommentData, FollowingCreator, Plan, PostBody, PostListItem, SupportInfo } from './types';

const API = 'https://api.fanbox.cc';
/** post.listCreator accepts up to 300 per page; paginateCreator hands out pages of 10. */
const LIST_LIMIT = 300;
const COMMENT_LIMIT = 50;
const COMMENT_MAX_PAGES = 20;

export interface ListPage {
  items: PostListItem[];
  nextUrl: string | null;
}

/** api.fanbox.cc client. Every call goes through the gate, so the request rate is the gate's, never ours. */
export class FanboxApi {
  readonly gate: RequestGate;

  constructor(gate: RequestGate | GateOptions, private readonly fetcher: typeof fetch = (...args) => fetch(...args)) {
    this.gate = gate instanceof RequestGate ? gate : new RequestGate(gate);
  }

  /** GET a JSON endpoint. The body is parsed from text so that in Firefox it is the content script's own object (no Xray wrapper). */
  async get<T>(url: string, signal?: AbortSignal): Promise<T> {
    return this.gate.run(async () => {
      let response: Response;
      try {
        response = await this.fetcher(url, { credentials: 'include', signal });
      } catch (error) {
        if ((error as Error)?.name === 'AbortError') throw new ApiError('aborted', 'aborted');
        throw new ApiError(`network: ${(error as Error)?.message ?? error}`, 'network');
      }
      if (!response.ok) {
        const retryAfter = parseRetryAfter(response.headers.get('retry-after'), Date.now());
        throw new ApiError(`HTTP ${response.status}`, classifyStatus(response.status), response.status, retryAfter);
      }
      return JSON.parse(await response.text()) as T;
    }, signal);
  }

  async creator(creatorId: string, signal?: AbortSignal): Promise<{ creatorId: string; user: { userId: string; name: string } }> {
    const data = await this.get<{ body: { creatorId: string; user: { userId: string; name: string } } }>(
      `${API}/creator.get?creatorId=${encodeURIComponent(creatorId)}`,
      signal,
    );
    return data.body;
  }

  /** URLs of a creator's post list, newest first, 300 posts each. */
  async creatorListUrls(creatorId: string, signal?: AbortSignal): Promise<string[]> {
    const data = await this.get<{ body: { pageUrls?: string[] } | string[] }>(
      `${API}/post.paginateCreator?creatorId=${encodeURIComponent(creatorId)}`,
      signal,
    );
    const pages = Array.isArray(data.body) ? data.body : (data.body.pageUrls ?? []);
    const step = LIST_LIMIT / 10;
    const urls: string[] = [];
    for (let i = 0; i < pages.length; i += step) urls.push(pages[i]!.replace(/([?&])limit=\d+/, `$1limit=${LIST_LIMIT}`));
    return urls;
  }

  async creatorList(url: string, signal?: AbortSignal): Promise<PostListItem[]> {
    const data = await this.get<{ body: { posts?: PostListItem[]; items?: PostListItem[] } | PostListItem[] }>(url, signal);
    if (Array.isArray(data.body)) return data.body;
    return data.body.posts ?? data.body.items ?? [];
  }

  async supporting(nextUrl: string | null, signal?: AbortSignal): Promise<ListPage> {
    const url = nextUrl ?? `${API}/post.listSupporting?limit=${LIST_LIMIT}`;
    const data = await this.get<{ body: ListPage }>(url, signal);
    return { items: data.body.items ?? [], nextUrl: data.body.nextUrl ?? null };
  }

  async tagged(userId: string, tag: string, nextUrl: string | null, signal?: AbortSignal): Promise<ListPage> {
    const url = nextUrl ?? `${API}/post.listTagged?tag=${encodeURIComponent(tag)}&userId=${encodeURIComponent(userId)}`;
    const data = await this.get<{ body: ListPage }>(url, signal);
    return { items: data.body.items ?? [], nextUrl: data.body.nextUrl ?? null };
  }

  async following(signal?: AbortSignal): Promise<FollowingCreator[]> {
    const data = await this.get<{ body: FollowingCreator[] | { creators: FollowingCreator[] } }>(`${API}/creator.listFollowing`, signal);
    return Array.isArray(data.body) ? data.body : (data.body.creators ?? []);
  }

  async post(postId: string, signal?: AbortSignal): Promise<PostBody> {
    const data = await this.get<{ body: { post: PostBody } | PostBody }>(`${API}/post.info?postId=${postId}`, signal);
    return 'post' in data.body ? data.body.post : data.body;
  }

  /** All comments of a post (at most 1000), flat; replies are put under their parents by the renderers. */
  async comments(postId: string, signal?: AbortSignal): Promise<CommentData[]> {
    const seen = new Set<string>();
    const all: CommentData[] = [];
    let url: string | null = `${API}/post.getComments?postId=${postId}&offset=0&limit=${COMMENT_LIMIT}`;
    for (let page = 0; url && page < COMMENT_MAX_PAGES; page++) {
      const data: { body: { commentList: { items: CommentData[]; nextUrl: string | null } } } = await this.get(url, signal);
      const list = data.body.commentList;
      for (const comment of list.items ?? []) {
        if (comment?.id && !seen.has(comment.id)) {
          seen.add(comment.id);
          all.push(comment);
        }
      }
      url = list.nextUrl;
    }
    return all;
  }

  async supportingPlans(signal?: AbortSignal): Promise<Plan[]> {
    const data = await this.get<{ body: Plan[] | { plans: Plan[] } }>(`${API}/plan.listSupporting`, signal);
    return Array.isArray(data.body) ? data.body : (data.body.plans ?? []);
  }

  async supportInfo(creatorId: string, signal?: AbortSignal): Promise<SupportInfo> {
    const data = await this.get<{ body: SupportInfo }>(
      `${API}/legacy/support/creator?creatorId=${encodeURIComponent(creatorId)}`,
      signal,
    );
    return data.body;
  }
}
