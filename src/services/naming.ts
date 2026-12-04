/**
 * File names from templates such as `fanbox/{user}/{date}-{title}/{index}`.
 * `/` makes folders; `{ext}` is added at the end automatically.
 */

export interface NameData {
  postId: string;
  title: string;
  /** original file name without extension */
  name: string;
  ext: string;
  index: number;
  tags: string[];
  /** ISO date of the post */
  date: string;
  /** when the download task started */
  taskDate: Date;
  fee: number;
  user: string;
  creatorId: string;
  uid: string;
  pva: { P: number; V: number; A: number };
}

export interface NamingOptions {
  dateFormat: string;
  zeroPadding: boolean;
  zeroPaddingLength: number;
  /** zh/ja style 【15P1V】 or English style [15P+1V] for {PVA} */
  pvaStyle: 'cjk' | 'en';
  /** Longest whole path in characters (Windows); 0 or absent: no limit on the whole path. */
  maxPath?: number;
}

/** Folder and file names longer than this are cut: 255 is the limit almost everywhere. */
export const MAX_NAME_CHARS = 250;
/** Linux and macOS count bytes (UTF-8): a Japanese character is 3. */
export const MAX_NAME_BYTES = 250;
/** No part is cut shorter than this to fit the whole path. */
const MIN_PART = 12;
const ELLIPSIS = '…';

/** Is this Windows (where a path breaks at 260 characters)? */
export function isWindows(nav: { userAgent?: string; userAgentData?: { platform?: string } } = globalThis.navigator ?? {}): boolean {
  const platform = nav.userAgentData?.platform;
  return platform ? /windows/i.test(platform) : /Windows/i.test(nav.userAgent ?? '');
}

const utf8Length = (text: string) => new TextEncoder().encode(text).length;

/** Cuts text to fit, never through a surrogate pair, ending in "…"; trailing spaces and dots go too. */
function cut(text: string, maxChars: number, maxBytes = Infinity): string {
  if (text.length <= maxChars && utf8Length(text) <= maxBytes) return text;
  const chars = Array.from(text);
  let out = '';
  let bytes = utf8Length(ELLIPSIS);
  for (const ch of chars) {
    const b = utf8Length(ch);
    if (out.length + ch.length + ELLIPSIS.length > maxChars || bytes + b > maxBytes) break;
    out += ch;
    bytes += b;
  }
  return out.replace(/[\s.．]+$/u, '') + ELLIPSIS;
}

// CON, PRN, AUX, NUL, COM1–9, LPT1–9: Windows refuses them as names, with any extension
const RESERVED = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\.|$)/i;

/**
 * Makes a relative path safe to save everywhere: reserved names get an underscore, each name fits
 * 250 characters and 250 bytes, and with maxPath the whole path is shortened, longest name first,
 * keeping the extension. The same input always gives the same path.
 */
export function fitPath(path: string, maxPath = 0): string {
  const parts = path.split('/');
  const last = parts.length - 1;
  const fileExt = /(\.[A-Za-z0-9]{1,8})$/.exec(parts[last]!)?.[1] ?? '';
  // The extension is kept out of every cut
  const stems = parts.map((p, i) => (i === last && fileExt ? p.slice(0, -fileExt.length) : p));
  const extOf = (i: number) => (i === last ? fileExt : '');
  for (let i = 0; i < stems.length; i++) {
    if (RESERVED.test(stems[i]! + extOf(i))) stems[i] = `${stems[i]}_`;
    stems[i] = cut(stems[i]!, MAX_NAME_CHARS - extOf(i).length, MAX_NAME_BYTES - utf8Length(extOf(i)));
  }
  const total = () => stems.reduce((n, s, i) => n + s.length + extOf(i).length, 0) + last;
  if (maxPath > 0) {
    let guard = 200;
    while (total() > maxPath && guard-- > 0) {
      // The longest name gives way first
      let longest = -1;
      for (let i = 0; i < stems.length; i++) if (stems[i]!.length > MIN_PART && (longest < 0 || stems[i]!.length > stems[longest]!.length)) longest = i;
      if (longest < 0) break;
      const over = total() - maxPath;
      stems[longest] = cut(stems[longest]!, Math.max(MIN_PART, stems[longest]!.length - over));
    }
  }
  return stems.map((s, i) => s + extOf(i)).join('/');
}

export const DEFAULT_IMAGE_TEMPLATE = 'fanbox/{user}/{date}-{title}/{index}';
export const DEFAULT_FILE_TEMPLATE = 'fanbox/{user}/{date}-{title}/{name}';

export const DEFAULT_NAMING: NamingOptions = {
  dateFormat: 'YYYY-MM-DD',
  zeroPadding: true,
  zeroPaddingLength: 3,
  pvaStyle: 'en',
};

/** Tokens, in the order the settings show them. `{create_id}`, `{post_id}`, `{uid}` stay for old templates. */
export const TOKENS = [
  '{user}',
  '{creator_id}',
  '{user_id}',
  '{postid}',
  '{title}',
  '{date}',
  '{task_date}',
  '{index}',
  '{name}',
  '{ext}',
  '{tags}',
  '{fee}',
  '{PVA}',
] as const;

const UNSAFE = /[\u0000-\u001f\u007f-\u009f ­؀-؅؜۝܏࣢᠎ -‏‪-  ⁠-⁤⁦-⁯﷐-﷯﻿￹-￻￾￿]/g;
const FULL_WIDTH: Record<string, string> = {
  '\\': '＼',
  '/': '／',
  ':': '：',
  '?': '？',
  '"': '＂',
  '<': '＜',
  '>': '＞',
  '*': '＊',
  '|': '｜',
  '~': '～',
};

/** Removes control characters and turns characters Windows forbids into their full-width forms. */
export function safeName(text: string): string {
  return text.replace(UNSAFE, '').replace(/[\\/:?"<>*|~]/g, (c) => FULL_WIDTH[c]!);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** YYYY YY MMMM MMM MM DD hh mm ss */
export function formatDate(input: string | number | Date, format: string): string {
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const parts: Record<string, string> = {
    YYYY: String(d.getFullYear()),
    YY: String(d.getFullYear()).slice(-2),
    MMMM: MONTHS_LONG[d.getMonth()]!,
    MMM: MONTHS[d.getMonth()]!,
    MM: pad(d.getMonth() + 1),
    DD: pad(d.getDate()),
    hh: pad(d.getHours()),
    mm: pad(d.getMinutes()),
    ss: pad(d.getSeconds()),
  };
  return format.replace(/YYYY|YY|MMMM|MMM|MM|DD|hh|mm|ss/g, (token) => parts[token]!);
}

function pvaText(pva: NameData['pva'], style: NamingOptions['pvaStyle']): string {
  const parts = [pva.P && `${pva.P}P`, pva.V && `${pva.V}V`, pva.A && `${pva.A}A`].filter(Boolean) as string[];
  if (!parts.length) return '';
  return style === 'cjk' ? `【${parts.join('')}】` : `[${parts.join('+')}]`;
}

const SEPARATORS = ['-', '_', ' ', ',', '&', '#'];

export function buildFileName(template: string, data: NameData, options: NamingOptions = DEFAULT_NAMING): string {
  const index = String(data.index);
  const values: Record<string, string> = {
    '{postid}': data.postId,
    '{post_id}': data.postId,
    '{title}': data.title,
    '{name}': data.name,
    '{ext}': data.ext,
    '{index}': options.zeroPadding ? index.padStart(options.zeroPaddingLength, '0') : index,
    '{tags}': data.tags.join(','),
    '{date}': formatDate(data.date, options.dateFormat),
    '{task_date}': formatDate(data.taskDate, options.dateFormat),
    '{fee}': String(data.fee),
    '{user}': data.user,
    '{create_id}': data.creatorId,
    '{creator_id}': data.creatorId,
    '{uid}': data.uid,
    '{user_id}': data.uid,
    '{PVA}': pvaText(data.pva, options.pvaStyle),
  };

  // Characters typed into the template itself are made safe, except the folder separator
  let result = safeName(template || DEFAULT_IMAGE_TEMPLATE).replace(/／/g, '/');

  for (const [token, raw] of Object.entries(values)) {
    if (!result.includes(token)) continue;
    // An empty token takes the separator in front of it away: `-{tags}` leaves no lone dash
    if (raw === '') for (const sep of SEPARATORS) result = result.split(sep + token).join('');
    result = result.split(token).join(safeName(raw));
  }

  const parts = result
    .split('/')
    .map((part) =>
      part
        .trim()
        // Chrome refuses a folder or file name that starts or ends with a dot
        .replace(/^\.+/, (m) => '．'.repeat(m.length))
        .replace(/\.+$/, (m) => '．'.repeat(m.length)),
    )
    .filter(Boolean);
  const base = parts.join('/') || data.name || data.postId;
  return fitPath(data.ext ? `${base}.${data.ext}` : base, options.maxPath);
}

export function isImageExt(ext: string): boolean {
  return ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'].includes(ext.toLowerCase());
}
