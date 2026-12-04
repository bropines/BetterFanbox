import type { ArticleBlock, ImageData, FileData, PostBody, ServiceProvider } from '../api/types';
import { fileAllowed, fileTypeOf, OPEN_FILE_FILTER, type FileFilter } from './filters';

/**
 * Turns one post.info answer into the files to save and the text that goes with them.
 * Pure: everything that depends on settings comes in through ParseOptions.
 */

export interface PostMeta {
  postId: string;
  title: string;
  /** publishedDatetime */
  date: string;
  updated: string;
  fee: number;
  /** creator display name */
  user: string;
  /** creator numeric user id */
  uid: string;
  creatorId: string;
  tags: string[];
  type: PostBody['type'];
}

export interface FileItem {
  /** Download history key: the URL without the host (compatible with old exported records). */
  key: string;
  /** Original name without extension (image id or uploaded file name). */
  name: string;
  ext: string;
  /** Position in the post: cover 0, then 1, 2, 3… */
  index: number;
  url: string;
  /** Tried when the first URL fails on the server (the original image → its thumbnail). */
  retryUrl?: string;
  size?: number;
  cover?: boolean;
}

export interface PostResult {
  meta: PostMeta;
  files: FileItem[];
  /** Plain text of the body, paragraphs separated by blank lines ('' when saving text is off). */
  text: string;
  links: string[];
  /** The viewer's plan does not unlock the body. */
  restricted: boolean;
  /** Images / videos / audio among `files`, for the {PVA} token. */
  pva: { P: number; V: number; A: number };
}

export interface ParseOptions {
  imageSize: 'original' | 'thumbnail';
  cover: boolean;
  links: boolean;
  text: boolean;
  fileFilter: FileFilter;
}

export const DEFAULT_PARSE: ParseOptions = {
  imageSize: 'original',
  cover: false,
  links: false,
  text: false,
  fileFilter: OPEN_FILE_FILTER,
};

const PROVIDERS: Record<ServiceProvider, string> = {
  youtube: 'https://www.youtube.com/watch?v=',
  fanbox: 'https://www.fanbox.cc/',
  gist: 'https://gist.github.com/',
  soundcloud: 'https://soundcloud.com/',
  vimeo: 'https://player.vimeo.com/video/',
  twitter: 'https://twitter.com/i/web/status/',
  google_forms: 'https://docs.google.com/forms/d/e/',
};

export function embedUrl(provider: ServiceProvider, id: string): string {
  return (PROVIDERS[provider] ?? '') + id + (provider === 'google_forms' ? '/viewform' : '');
}

const LINK_RE = /https?:\/\/[^\s<>"'）)\]】]+/g;
const TAG_RE = /<[^<>]+>/g;

export function linksIn(text: string): string[] {
  return text.match(LINK_RE) ?? [];
}

/** Turns a Google Drive embed address back into the address people share. */
export function unembedDrive(url: string): string {
  return url
    .replace('preview?usp=embed_googleplus', 'edit?usp=drive_link')
    .replace('embeddedfolderview?id=', 'drive/folders/')
    .replace('#list', '?usp=drive_link');
}

export function historyKey(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname.replace(/^\//, '');
  } catch {
    return url;
  }
}

function urlNameExt(url: string): { name: string; ext: string } {
  const last = url.split('?')[0]!.split('/').pop() || '';
  const dot = last.lastIndexOf('.');
  return dot > 0 ? { name: last.slice(0, dot), ext: last.slice(dot + 1).toLowerCase() } : { name: last, ext: '' };
}

export function metaOf(post: PostBody): PostMeta {
  return {
    postId: post.id,
    title: post.title,
    date: post.publishedDatetime,
    updated: post.updatedDatetime,
    fee: post.feeRequired,
    user: post.user?.name ?? '',
    uid: post.user?.userId ?? '',
    creatorId: post.creatorId,
    tags: post.tags ?? [],
    type: post.type,
  };
}

export function parsePost(post: PostBody, options: ParseOptions = DEFAULT_PARSE): PostResult {
  const files: FileItem[] = [];
  const links: string[] = [];
  const paragraphs: string[] = [];
  let index = 0;

  const addImage = (image: ImageData) => {
    index++;
    const file = { name: image.id, ext: image.extension.toLowerCase() };
    if (!fileAllowed(options.fileFilter, file)) return;
    const url = options.imageSize === 'original' ? image.originalUrl : image.thumbnailUrl;
    files.push({
      key: historyKey(image.originalUrl),
      ...file,
      index,
      url,
      ...(url !== image.thumbnailUrl ? { retryUrl: image.thumbnailUrl } : {}),
    });
  };
  const addFile = (data: FileData) => {
    index++;
    const file = { name: data.name, ext: data.extension.toLowerCase() };
    if (!fileAllowed(options.fileFilter, file)) return;
    files.push({ key: historyKey(data.url), ...file, index, url: data.url, size: data.size });
  };
  const addText = (text: string) => {
    if (options.links) links.push(...linksIn(text));
    if (options.text && text.trim()) paragraphs.push(text.trim());
  };

  if (options.cover && post.coverImageUrl) {
    // Without the resize part of the path the cover URL serves the full image
    const url = post.coverImageUrl.replace(/\/c\/\d+x\d+[^/]*/, '');
    const { name, ext } = urlNameExt(url);
    if (fileAllowed(options.fileFilter, { name, ext })) {
      files.push({ key: historyKey(url), name, ext, index: 0, url, cover: true });
    }
  }

  const body = post.body;
  if (body) {
    switch (post.type) {
      case 'article': {
        const b = body as Extract<PostBody, { type: 'article' }>['body'] & object;
        let current: string[] = [];
        const flush = () => {
          if (current.length) addText(current.join('\n'));
          current = [];
        };
        for (const block of b.blocks as ArticleBlock[]) {
          if (block.type === 'p' || block.type === 'header') {
            if (block.text) current.push(block.type === 'header' ? `\n${block.text}\n` : block.text);
            else flush();
            if (options.links) block.links?.forEach((l) => links.push(l.url));
          } else if (block.type === 'image') {
            flush();
            const image = b.imageMap[block.imageId];
            if (image) addImage(image);
          } else if (block.type === 'file') {
            flush();
            const file = b.fileMap[block.fileId];
            if (file) addFile(file);
          }
        }
        flush();
        if (options.links) {
          for (const embed of Object.values(b.embedMap ?? {})) links.push(embedUrl(embed.serviceProvider, embed.contentId));
          for (const embed of Object.values(b.urlEmbedMap ?? {})) {
            if (embed.type === 'default') links.push(String(embed.url));
            else if (embed.type === 'html' || embed.type === 'html.card') {
              const src = String(embed.html).match(/iframe src="(https?:[^"]+)"/);
              if (src) links.push(unembedDrive(src[1]!));
            } else if (embed.type === 'fanbox.post') {
              const info = (embed as { postInfo: { id: string; creatorId: string } }).postInfo;
              links.push(`https://www.fanbox.cc/@${info.creatorId}/posts/${info.id}`);
            }
          }
        }
        break;
      }
      case 'image': {
        const b = body as { text: string; images: ImageData[] };
        addText(b.text ?? '');
        b.images?.forEach(addImage);
        break;
      }
      case 'file': {
        const b = body as { text: string; files: FileData[] };
        addText(b.text ?? '');
        b.files?.forEach(addFile);
        break;
      }
      case 'text': {
        addText((body as { text: string }).text ?? '');
        break;
      }
      case 'video': {
        const b = body as { text: string; video: { serviceProvider: ServiceProvider; videoId: string } };
        addText(b.text ?? '');
        if (options.links && b.video) links.push(embedUrl(b.video.serviceProvider, b.video.videoId));
        break;
      }
      case 'entry': {
        const html = (body as { html: string }).html ?? '';
        addText(html.replace(/<br\s*\/?>/gi, '\n').replace(TAG_RE, ''));
        // Old "entry" posts link their images: <a href="https://...jpg" ...>
        for (const match of html.matchAll(/<a[^>]+href="(https:[^"]+\.(?:jpe?g|png|gif|bmp))"/gi)) {
          const url = match[1]!;
          const { name, ext } = urlNameExt(url);
          addImage({ id: name, extension: ext, originalUrl: url, thumbnailUrl: url, width: 0, height: 0 });
        }
        break;
      }
    }
  }

  const pva = { P: 0, V: 0, A: 0 };
  for (const file of files) {
    const type = fileTypeOf(file.ext);
    if (type === 'image') pva.P++;
    else if (type === 'video') pva.V++;
    else if (type === 'music') pva.A++;
  }

  return {
    meta: metaOf(post),
    files,
    text: paragraphs.join('\n\n'),
    links: [...new Set(links)],
    restricted: !body,
    pva,
  };
}
