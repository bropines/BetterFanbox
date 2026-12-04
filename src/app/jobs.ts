import { getModuleSetting, isModuleEnabled } from '../core/registry';
import { getLanguage, t } from '../i18n';
import { getPlatform } from '../platform';
import { OPEN_FILE_FILTER, OPEN_POST_FILTER, FILE_TYPE_NAMES, splitWords, type FileFilter, type PostFilter } from '../services/filters';
import { DEFAULT_FILE_TEMPLATE, DEFAULT_IMAGE_TEMPLATE } from '../services/naming';
import { Job, type JobEnv, type JobSource } from '../services/job';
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

const date = (value: string, endOfDay = false) => {
  if (!value) return 0;
  const ms = Date.parse(value + (endOfDay ? 'T23:59:59' : 'T00:00:00'));
  return Number.isFinite(ms) ? ms : 0;
};

export function postFilterFromSettings(): PostFilter {
  if (!isModuleEnabled('filters')) return OPEN_POST_FILTER;
  const s = <T>(key: string) => getModuleSetting('filters', key) as T;
  return {
    free: s<boolean>('free'),
    paid: s<boolean>('paid'),
    feeMode: s<PostFilter['feeMode']>('feeMode'),
    fee: s<number>('fee'),
    idMode: s<PostFilter['idMode']>('idMode'),
    id: s<number>('id'),
    dateFrom: date(s<string>('dateFrom')),
    dateTo: date(s<string>('dateTo'), true),
    titleMust: splitWords(s<string[]>('titleMust')),
    titleNot: splitWords(s<string[]>('titleNot')),
  };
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

export function namingFromSettings(): JobEnv['naming'] {
  return {
    image: getModuleSetting<string>('naming', 'imageTemplate') || DEFAULT_IMAGE_TEMPLATE,
    file: getModuleSetting<string>('naming', 'fileTemplate') || DEFAULT_FILE_TEMPLATE,
    options: {
      dateFormat: getModuleSetting<string>('naming', 'dateFormat') || 'YYYY-MM-DD',
      zeroPadding: getModuleSetting<boolean>('naming', 'zeroPadding'),
      zeroPaddingLength: getModuleSetting<number>('naming', 'zeroPaddingLength'),
      pvaStyle: /^(zh|ja)/.test(getLanguage()) ? 'cjk' : 'en',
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
}

export function buildEnv(options: StartOptions = {}): JobEnv {
  const textOn = isModuleEnabled('content.text');
  const linksOn = isModuleEnabled('content.links');
  const history = isModuleEnabled('history');
  const platform = getPlatform();
  const zipSetting = getModuleSetting<string>('download', 'zipPerPost');
  return {
    api: getApi(),
    postFilter: postFilterFromSettings(),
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
    autoStart: getModuleSetting<boolean>('download', 'autoStart'),
    zipPerPost: zipSetting === 'always' || (zipSetting === 'auto' && !platform.supportsFolders),
    queue: {
      concurrency: () => getModuleSetting<number>('download', 'threads'),
      interval: () => getModuleSetting<number>('download', 'downloadInterval') * 1000,
      conflict: () => getModuleSetting<'uniquify' | 'overwrite'>('download', 'conflict'),
      gate: () => {
        const limit = dailyLimitBytes();
        return limit !== null && bytesToday() >= limit ? t('limits.reached') : null;
      },
    },
    onBytes: addBytes,
  };
}

/** Starts a task unless one is running. Returns it, or null when busy. */
export async function startJob(source: JobSource, label: string, options: StartOptions = {}): Promise<Job | null> {
  if (isBusy()) return null;
  await loadLimits();
  const job = new Job(source, label, buildEnv(options));
  current = job;
  jobEvents.emit('job', job);
  void job.run();
  return job;
}

export function clearFinishedJob(): void {
  if (current && !isBusy()) {
    current = null;
    jobEvents.emit('job', null);
  }
}
