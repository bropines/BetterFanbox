import type { PostListItem } from '../api/types';

/** File types Fanbox accepts as uploads (bmp only in old posts). Anything else counts as "other". */
export const FILE_TYPES = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'],
  music: ['wav', 'mp3', 'flac', 'm4a', 'ogg'],
  video: ['mp4', 'mov', 'avi', 'webm'],
  compressed: ['zip', 'rar', '7z'],
  ps: ['psd', 'clip', 'sai', 'kra'],
  other: [] as string[],
} as const;

export type FileType = keyof typeof FILE_TYPES;
export const FILE_TYPE_NAMES = Object.keys(FILE_TYPES) as FileType[];

export function fileTypeOf(ext: string): FileType {
  const lower = ext.toLowerCase();
  for (const type of FILE_TYPE_NAMES) if ((FILE_TYPES[type] as readonly string[]).includes(lower)) return type;
  return 'other';
}

export interface PostFilter {
  free: boolean;
  paid: boolean;
  feeMode: 'off' | '>=' | '=' | '<=';
  fee: number;
  idMode: 'off' | '>' | '<';
  id: number;
  /** ms since epoch, 0 = no bound */
  dateFrom: number;
  dateTo: number;
  titleMust: string[];
  titleNot: string[];
}

export interface FileFilter {
  types: Record<FileType, boolean>;
  nameMust: string[];
  nameNot: string[];
}

export const OPEN_POST_FILTER: PostFilter = {
  free: true,
  paid: true,
  feeMode: 'off',
  fee: 0,
  idMode: 'off',
  id: 0,
  dateFrom: 0,
  dateTo: 0,
  titleMust: [],
  titleNot: [],
};

export const OPEN_FILE_FILTER: FileFilter = {
  types: { image: true, music: true, video: true, compressed: true, ps: true, other: true },
  nameMust: [],
  nameNot: [],
};

export type PostSkipReason = 'feeType' | 'feeRange' | 'id' | 'date' | 'titleMust' | 'titleNot';

const includesAny = (text: string, words: string[]) => {
  const lower = text.toLowerCase();
  return words.some((w) => w && lower.includes(w.toLowerCase()));
};

/** Why a post is skipped, or null when it passes. Works on list items, so no post.info is spent on a skipped post. */
export function postSkipReason(filter: PostFilter, post: Pick<PostListItem, 'id' | 'feeRequired' | 'publishedDatetime' | 'title'>): PostSkipReason | null {
  const fee = post.feeRequired;
  if (fee > 0 ? !filter.paid : !filter.free) return 'feeType';
  if (filter.feeMode !== 'off') {
    const ok = filter.feeMode === '>=' ? fee >= filter.fee : filter.feeMode === '<=' ? fee <= filter.fee : fee === filter.fee;
    if (!ok) return 'feeRange';
  }
  if (filter.idMode !== 'off') {
    const id = Number(post.id);
    if (filter.idMode === '>' ? !(id > filter.id) : !(id < filter.id)) return 'id';
  }
  if (filter.dateFrom || filter.dateTo) {
    const time = Date.parse(post.publishedDatetime);
    if ((filter.dateFrom && time < filter.dateFrom) || (filter.dateTo && time > filter.dateTo)) return 'date';
  }
  const words = filter.titleMust.filter(Boolean);
  if (words.length && !includesAny(post.title, words)) return 'titleMust';
  if (includesAny(post.title, filter.titleNot)) return 'titleNot';
  return null;
}

export function fileAllowed(filter: FileFilter, file: { ext: string; name: string }): boolean {
  if (!filter.types[fileTypeOf(file.ext)]) return false;
  const must = filter.nameMust.filter(Boolean);
  if (must.length && !includesAny(file.name, must)) return false;
  if (includesAny(file.name, filter.nameNot)) return false;
  return true;
}

/** Splits "a, b,c" / one per line into words. */
export function splitWords(value: string | string[]): string[] {
  const list = Array.isArray(value) ? value : value.split(/[,\n]/);
  return list.map((s) => s.trim()).filter(Boolean);
}
