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
  return data.ext ? `${base}.${data.ext}` : base;
}

export function isImageExt(ext: string): boolean {
  return ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'].includes(ext.toLowerCase());
}
