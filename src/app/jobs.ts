import { getModuleSetting, isModuleEnabled } from '../core/registry';
import { getLanguage, t } from '../i18n';
import { getPlatform, type ConflictAction } from '../platform';
import { OPEN_FILE_FILTER, OPEN_POST_FILTER, FILE_TYPE_NAMES, splitWords, type FileFilter, type PostFilter } from '../services/filters';
import { DEFAULT_FILE_TEMPLATE, DEFAULT_IMAGE_TEMPLATE, isWindows } from '../services/naming';
import { canStreamArchive, pickArchiveFile } from '../services/archive';
import { scopeFromSettings, type ScopeMode, type ScopeSettings } from '../services/scope';
import { Job, type DownloadMode, type JobEnv, type JobSource } from '../services/job';
import { addBytes, bytesToday, loadLimits } from '../services/limits';
import { Emitter } from '../utils/emitter';
import { apiEvents, getApi } from './api';

/** Builds a task from the current settings and keeps track of the running one (one at a time). */

export const jobEvents = new Emitter<{ job: Job | null }>();
let current: Job | null = null;

apiEvents.on('wait', ({ ms }) => current?.noteWait(ms));

export function currentJob(): Job | null {
  return current;
}

export function isBusy(): boolean {
  return !!current && current.state.phase !== 'done' && current.state.phase !== 'stopped';
}

export function postFilterFromSettings(): PostFilter {
  if (!isModuleEnabled('filters')) return OPEN_POST_FILTER;
  const s = <T>(key: string) => getModuleSetting('filters', key) as T;
  return {
    free: s<boolean>('free'),
    paid: s<boolean>('paid'),
    feeMode: s<PostFilter['feeMode']>('feeMode'),
    fee: s<number>('fee'),
    // The date and ID range moved to the crawl range (scopeFromSettings)
    idMode: 'off',
    id: 0,
    dateFrom: 0,
    dateTo: 0,
    titleMust: splitWords(s<string[]>('titleMust')),
    titleNot: splitWords(s<string[]>('titleNot')),
  };
}

export function scopeSettings(): ScopeSettings {
  const s = <T>(key: string) => getModuleSetting('scope', key) as T;
  return { mode: s<ScopeMode>('mode'), dateFrom: s<string>('dateFrom'), dateTo: s<string>('dateTo'), idFrom: s<number>('idFrom'), idTo: s<number>('idTo'), count: s<number>('count') };
}

export function fileFilterFromSettings(): FileFilter {
  if (!isModuleEnabled('filters')) return OPEN_FILE_FILTER;
  const types = Object.fromEntries(FILE_TYPE_NAMES.map((type) => [type, getModuleSetting<boolean>('filters', `type.${type}`)])) as FileFilter['types'];
  return {
    types,
    nameMust: splitWords(getModuleSetting<string[]>('filters', 'nameMust')),
    nameNot: splitWords(getModuleSetting<string[]>('filters', 'nameNot')),
  };
}

/** The whole-path limit: on Windows (or always, if chosen), else none. */
export function maxPathSetting(): number {
  const mode = getModuleSetting<string>('naming', 'pathLimit');
  const on = mode === 'always' || (mode === 'auto' && isWindows());
  return on ? getModuleSetting<number>('naming', 'maxPath') : 0;
}

export function namingFromSettings(): JobEnv['naming'] {
  return {
    image: getModuleSetting<string>('naming', 'imageTemplate') || DEFAULT_IMAGE_TEMPLATE,
    file: getModuleSetting<string>('naming', 'fileTemplate') || DEFAULT_FILE_TEMPLATE,
    options: {
      dateFormat: getModuleSetting<string>('naming', 'dateFormat') || 'YYYY-MM-DD',
      zeroPadding: getModuleSetting<boolean>('naming', 'zeroPadding'),
      zeroPaddingLength: getModuleSetting<number>('naming', 'zeroPaddingLength'),
      pvaStyle: /^(zh|ja)/.test(getLanguage()) ? 'cjk' : 'en',
      maxPath: maxPathSetting(),
    },
  };
}

export function dailyLimitBytes(): number | null {
  if (!isModuleEnabled('limits')) return null;
  return getModuleSetting<number>('limits', 'dailyGiB') * 1024 ** 3;
}

export interface StartOptions {
  onlyNew?: boolean;
  /** Overrides the history setting (resume always skips what is already saved). */
  dedup?: boolean;
  /** How to save; the "Save as" setting when absent. */
  mode?: DownloadMode;
  /** The archive file already picked by the caller. */
  handle?: FileSystemFileHandle | null;
}

/** Archive name: the task label and the date, without characters file systems refuse. */
export function archiveName(label: string, when = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())} ${pad(when.getHours())}-${pad(when.getMinutes())}`;
  const clean = label.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  return `fanbox ${clean} ${stamp}`.trim();
}

export function defaultMode(): 'zip' | 'files' {
  return getModuleSetting<string>('download', 'mode') === 'files' ? 'files' : 'zip';
}

export function streamArchiveWanted(): boolean {
  return getModuleSetting<boolean>('download', 'archiveStream') && canStreamArchive();
}

export function buildEnv(options: StartOptions = {}, label = ''): JobEnv {
  const textOn = isModuleEnabled('content.text');
  const linksOn = isModuleEnabled('content.links');
  const history = isModuleEnabled('history');
  const platform = getPlatform();
  const zipSetting = getModuleSetting<string>('download', 'zipPerPost');
  return {
    api: getApi(),
    postFilter: postFilterFromSettings(),
    scope: scopeFromSettings(scopeSettings()),
    parse: {
      imageSize: getModuleSetting<'original' | 'thumbnail'>('download', 'imageSize'),
      cover: isModuleEnabled('content.cover'),
      links: linksOn,
      text: textOn,
      fileFilter: fileFilterFromSettings(),
    },
    naming: namingFromSettings(),
    text:
      textOn || linksOn
        ? {
            format: textOn ? getModuleSetting<'txt' | 'html'>('content.text', 'format') : 'txt',
            labels: {
              links: t('text.links'),
              comments: t('text.comments'),
              source: t('text.source'),
              restricted: t('text.restricted'),
            },
          }
        : null,
    comments: isModuleEnabled('content.comments'),
    dedup: history && (options.dedup ?? getModuleSetting<boolean>('history', 'dedup')),
    recordHistory: history,
    onlyNew: history && (options.onlyNew ?? false),
    mode: options.mode ?? defaultMode(),
    archive: {
      name: archiveName(label),
      stream: streamArchiveWanted(),
      partBytes: Math.max(100, getModuleSetting<number>('download', 'archivePartMB')) * 1024 * 1024,
      ...(options.handle !== undefined ? { handle: options.handle } : {}),
    },
    zipPerPost: zipSetting === 'always' || (zipSetting === 'auto' && !platform.supportsFolders),
    queue: {
      concurrency: () => getModuleSetting<number>('download', 'threads'),
      interval: () => getModuleSetting<number>('download', 'downloadInterval') * 1000,
      conflict: () => getModuleSetting<ConflictAction>('download', 'conflict'),
      gate: () => {
        const limit = dailyLimitBytes();
        return limit !== null && bytesToday() >= limit ? t('limits.reached') : null;
      },
    },
    onBytes: addBytes,
  };
}

/**
 * Starts a task unless one is running. Returns it, null when busy, or 'cancelled' when the user
 * closed the "save archive as" dialog. Call it from a click: that dialog needs one.
 */
export async function startJob(source: JobSource, label: string, options: StartOptions = {}): Promise<Job | null | 'cancelled'> {
  if (isBusy()) return null;
  const mode = options.mode ?? defaultMode();
  let handle = options.handle;
  if (mode === 'zip' && handle === undefined && streamArchiveWanted()) {
    // First, while the click still counts as a user gesture
    const picked = await pickArchiveFile(archiveName(label));
    if (picked === 'cancel') return 'cancelled';
    handle = picked === 'unavailable' ? null : picked;
  }
  await loadLimits();
  const job = new Job(source, label, buildEnv({ ...options, mode, ...(handle !== undefined ? { handle } : {}) }, label));
  current = job;
  jobEvents.emit('job', job);
  void job.run();
  return job;
}

/** Runs the failed files of a finished task again, saved the same way. */
export function retryFailed(job: Job): Promise<Job | null | 'cancelled'> {
  const items = job.failedItems.map((f) => f.item);
  return startJob({ kind: 'items', items }, t('label.retry', { label: job.label }), {
    mode: job.downloadMode ?? defaultMode(),
    dedup: false,
  });
}

/** A text file listing the failed files: name, address, error. */
export function saveFailedList(job: Job): void {
  const lines = job.failedItems.flatMap(({ item, error }) => [item.filename, item.url ?? '', error, '']);
  const blob = new Blob([[job.label, '', ...lines].join('\r\n')], { type: 'text/plain;charset=utf-8' });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
  void getPlatform().download({ blob, filename: `fanbox/failed ${stamp}.txt`, conflict: 'uniquify' });
}

export function clearFinishedJob(): void {
  if (current && !isBusy()) {
    current = null;
    jobEvents.emit('job', null);
  }
}
