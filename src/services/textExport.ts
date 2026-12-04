import type { ArticleBlock, CommentData, PostBody } from '../api/types';
import { postUrl } from '../core/page';
import { embedUrl, linksIn, type PostResult } from './parse';
import { formatDate } from './naming';

/** The text file of a post: body, links and comments, as plain text or a standalone HTML page. */

export interface TextLabels {
  links: string;
  comments: string;
  source: string;
  restricted: string;
}

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const stripTags = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^<>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

/** Comments with replies nested under their parents, oldest first. */
export function commentTree(comments: CommentData[]): CommentData[] {
  const byId = new Map<string, CommentData>();
  const walk = (list: CommentData[]) => {
    for (const c of list) {
      if (!byId.has(c.id)) byId.set(c.id, { ...c, replies: [] });
      if (c.replies?.length) walk(c.replies);
    }
  };
  walk(comments);
  const roots: CommentData[] = [];
  for (const c of byId.values()) {
    const parent = c.parentCommentId && c.parentCommentId !== c.id ? byId.get(c.parentCommentId) : undefined;
    if (parent) parent.replies.push(c);
    else roots.push(c);
  }
  const byDate = (a: CommentData, b: CommentData) => a.createdDatetime.localeCompare(b.createdDatetime);
  const sort = (list: CommentData[]) => {
    list.sort(byDate);
    list.forEach((c) => sort(c.replies));
  };
  sort(roots);
  return roots;
}

function commentLines(comments: CommentData[], depth = 0, out: string[] = []): string[] {
  for (const c of comments) {
    const indent = '  '.repeat(depth);
    out.push(`${indent}${c.user?.name ?? '—'} (${formatDate(c.createdDatetime, 'YYYY-MM-DD hh:mm')})`);
    for (const line of stripTags(c.body || '').split(/\r?\n/)) out.push(indent + line);
    out.push('');
    commentLines(c.replies, depth + 1, out);
  }
  return out;
}

export function buildText(result: PostResult, comments: CommentData[] | undefined, labels: TextLabels): string {
  const { meta } = result;
  const out = [meta.title, `${labels.source}: ${postUrl(meta.creatorId, meta.postId)}`, ''];
  if (result.restricted) out.push(labels.restricted, '');
  if (result.links.length) out.push(`${labels.links}:`, ...result.links, '');
  if (result.text) out.push(result.text, '');
  if (comments?.length) out.push(`${labels.comments}`, '---', ...commentLines(commentTree(comments)));
  return out.join('\r\n').trimEnd() + '\r\n';
}

/** Path of `to` relative to the folder of `from` (both relative to the download folder). */
export function relativePath(from: string, to: string): string {
  const a = from.split('/').slice(0, -1);
  const b = to.split('/');
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...Array(a.length - i).fill('..'), ...b.slice(i)].map(encodeURIComponent).join('/');
}

function linkify(text: string): string {
  let html = escape(text);
  for (const link of new Set(linksIn(text))) {
    const safe = escape(link);
    html = html.split(safe).join(`<a href="${safe}" rel="noreferrer">${safe}</a>`);
  }
  return html.replace(/\n/g, '<br>');
}

function commentsHtml(comments: CommentData[]): string {
  return comments
    .map(
      (c) => `<li><div class="c-head"><b>${escape(c.user?.name ?? '—')}</b> <time>${escape(formatDate(c.createdDatetime, 'YYYY-MM-DD hh:mm'))}</time></div>
<div class="c-body">${linkify(stripTags(c.body || ''))}</div>${c.replies.length ? `<ul>${commentsHtml(c.replies)}</ul>` : ''}</li>`,
    )
    .join('\n');
}

/**
 * A standalone page that reads like the post: paragraphs, headings and images in their places,
 * with images and files linked to where they were saved (`savedPaths`: history key → saved path).
 */
export function buildHtml(
  post: PostBody,
  result: PostResult,
  comments: CommentData[] | undefined,
  labels: TextLabels,
  htmlPath: string,
  savedPaths: Map<string, string>,
): string {
  const { meta } = result;
  const local = (url: string, fallback: string) => {
    const key = url.replace(/^https?:\/\/[^/]+\//, '');
    const saved = savedPaths.get(key);
    return saved ? relativePath(htmlPath, saved) : fallback;
  };
  const parts: string[] = [];
  const body = post.body;
  if (!body) parts.push(`<p class="muted">${escape(labels.restricted)}</p>`);
  else if (post.type === 'article') {
    const b = body as Extract<PostBody, { type: 'article' }>['body'] & object;
    for (const block of b.blocks as ArticleBlock[]) {
      if (block.type === 'p') parts.push(block.text ? `<p>${linkify(block.text)}</p>` : '<p class="gap"></p>');
      else if (block.type === 'header') parts.push(`<h2>${escape(block.text)}</h2>`);
      else if (block.type === 'image') {
        const image = b.imageMap[block.imageId];
        if (image) parts.push(`<figure><img loading="lazy" src="${escape(local(image.originalUrl, image.thumbnailUrl))}" alt=""></figure>`);
      } else if (block.type === 'file') {
        const file = b.fileMap[block.fileId];
        if (file) parts.push(`<p class="file"><a href="${escape(local(file.url, file.url))}">${escape(`${file.name}.${file.extension}`)}</a></p>`);
      } else if (block.type === 'embed') {
        const embed = b.embedMap[block.embedId];
        if (embed) {
          const url = embedUrl(embed.serviceProvider, embed.contentId);
          parts.push(`<p class="embed"><a href="${escape(url)}" rel="noreferrer">${escape(url)}</a></p>`);
        }
      }
    }
  } else {
    if (result.text) parts.push(`<p>${linkify(result.text)}</p>`);
    for (const file of result.files) {
      if (file.cover) continue;
      parts.push(
        /^(jpe?g|png|gif|bmp|webp)$/.test(file.ext)
          ? `<figure><img loading="lazy" src="${escape(local(file.url, file.url))}" alt=""></figure>`
          : `<p class="file"><a href="${escape(local(file.url, file.url))}">${escape(`${file.name}.${file.ext}`)}</a></p>`,
      );
    }
  }
  if (result.links.length && post.type !== 'article') {
    parts.push(`<h3>${escape(labels.links)}</h3><ul>${result.links.map((l) => `<li><a href="${escape(l)}" rel="noreferrer">${escape(l)}</a></li>`).join('')}</ul>`);
  }
  const url = postUrl(meta.creatorId, meta.postId);
  const tree = comments?.length ? commentTree(comments) : [];
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(meta.title)}</title>
<style>
:root{color-scheme:light dark;--fg:#18181b;--muted:#71717a;--bg:#fff;--card:#f4f4f5;--line:#e4e4e7}
@media (prefers-color-scheme:dark){:root{--fg:#fafafa;--muted:#a1a1aa;--bg:#09090b;--card:#18181b;--line:#27272a}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.75 system-ui,-apple-system,"Segoe UI","Hiragino Sans","Noto Sans JP",sans-serif}
main{max-width:760px;margin:0 auto;padding:40px 20px 80px}
h1{font-size:28px;line-height:1.3;margin:0 0 8px}
.meta{color:var(--muted);font-size:14px;margin-bottom:32px}
.meta a{color:inherit}
p{margin:0 0 4px;overflow-wrap:anywhere}.gap{height:16px}
h2{font-size:21px;margin:28px 0 12px}
figure{margin:20px 0}img{max-width:100%;height:auto;border-radius:8px;display:block;margin:0 auto}
.file a,.embed a{display:inline-block;padding:8px 12px;border:1px solid var(--line);border-radius:8px;background:var(--card);text-decoration:none;color:inherit}
.muted{color:var(--muted)}a{color:#2563eb}
section.comments{margin-top:48px;border-top:1px solid var(--line);padding-top:24px}
section.comments ul{list-style:none;padding-left:20px;margin:0}section.comments>ul{padding:0}
section.comments li{margin:12px 0}.c-head{font-size:14px}.c-head time{color:var(--muted);margin-left:6px}
</style>
</head>
<body>
<main>
<h1>${escape(meta.title)}</h1>
<div class="meta">${escape(meta.user)} · ${escape(formatDate(meta.date, 'YYYY-MM-DD hh:mm'))}${meta.fee ? ` · ¥${meta.fee}` : ''}${meta.tags.length ? ` · ${meta.tags.map(escape).join(', ')}` : ''}<br><a href="${escape(url)}">${escape(url)}</a></div>
${parts.join('\n')}
${tree.length ? `<section class="comments"><h3>${escape(labels.comments)}</h3><ul>${commentsHtml(tree)}</ul></section>` : ''}
</main>
</body>
</html>
`;
}
