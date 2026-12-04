import type { PageInfo } from './types';

const RESERVED_SUBDOMAINS = new Set(['www', 'api', 'downloads']);

/** Page type from a fanbox.cc URL. Pure, so it can be tested. */
export function pageFromUrl(href: string): PageInfo {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { kind: 'other', url: href };
  }
  const host = url.hostname;
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (!host.endsWith('fanbox.cc')) return { kind: 'other', url: href };

  const sub = host === 'fanbox.cc' ? 'www' : host.slice(0, -'.fanbox.cc'.length);
  let creatorId: string | undefined;
  let rest = path;

  if (!RESERVED_SUBDOMAINS.has(sub)) {
    // https://name.fanbox.cc/posts/123
    creatorId = sub;
  } else {
    // https://www.fanbox.cc/@name/posts/123
    const at = path.match(/^\/@([^/]+)(\/.*)?$/);
    if (at) {
      creatorId = decodeURIComponent(at[1]!);
      rest = at[2] || '/';
    }
  }

  if (!creatorId) {
    if (path === '/') return { kind: 'home', url: href };
    if (path === '/home/supporting' || path === '/creators/supporting') return { kind: 'supporting', url: href };
    if (path === '/creators/following') return { kind: 'following', url: href };
    return { kind: 'other', url: href };
  }

  if (rest === '/') return { kind: 'creator', creatorId, url: href };
  if (rest === '/posts') return { kind: 'posts', creatorId, url: href };
  const post = rest.match(/^\/posts\/(\d+)$/);
  if (post) return { kind: 'post', creatorId, postId: post[1]!, url: href };
  const tag = rest.match(/^\/tags\/([^/]+)$/);
  if (tag) return { kind: 'tag', creatorId, tag: decodeURIComponent(tag[1]!), url: href };
  // /plans, /shop and anything new: still the creator's site, but nothing to crawl there
  return { kind: 'other', creatorId, url: href };
}

/** Marks a node we put in <head>, so it is recognisable as ours. */
export function keepInHead<T extends Element>(node: T): T {
  node.setAttribute('data-pfd', '');
  return node;
}

export function postUrl(creatorId: string, postId: string): string {
  return `https://www.fanbox.cc/@${encodeURIComponent(creatorId)}/posts/${postId}`;
}
