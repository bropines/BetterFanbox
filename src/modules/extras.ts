import { registerAction } from '../app/actions';
import { getApi } from '../app/api';
import { currentJob, isBusy, jobEvents, startJob } from '../app/jobs';
import { ApiError } from '../api/gate';
import { getModuleSetting } from '../core/registry';
import type { PfdModule } from '../core/types';
import { t } from '../i18n';
import { getPlatform } from '../platform';
import type { PostListItem } from '../api/types';
import type { Job, JobSource } from '../services/job';
import { safeName } from '../services/naming';
import { toast } from '../ui/kit';
import { togglePanel } from '../ui/panel';
import { sleep } from '../utils/emitter';
import { LOGO_DARK, LOGO_LIGHT } from './fanCardAssets';

// ---- resume ------------------------------------------------------------------------------------

const RESUME_KEY = 'pfd.resume';

interface ResumeRecord {
  source: JobSource;
  label: string;
  at: number;
  /** 'collect': a list from "only list", reopened for the user to pick from again. */
  mode?: 'collect';
  /** Posts the user left out of that list. */
  excluded?: string[];
}

/** List items with only what reading and naming need, to keep the stored list small. */
function slim(items: PostListItem[]): PostListItem[] {
  return items.map((i) => ({
    id: i.id,
    title: i.title,
    feeRequired: i.feeRequired,
    publishedDatetime: i.publishedDatetime,
    updatedDatetime: i.updatedDatetime,
    tags: i.tags,
    commentCount: i.commentCount,
    isRestricted: i.isRestricted,
    user: { userId: i.user?.userId, name: i.user?.name } as PostListItem['user'],
    creatorId: i.creatorId,
    hasAdultContent: i.hasAdultContent,
    cover: i.cover ?? null,
  }));
}

/**
 * Remembers the running task; when a page closes in the middle of one, the next page offers to
 * continue. Continuing runs the same task again with history dedup, so saved files are skipped and
 * already read posts come from the post cache. A list from "only list" is kept as it is: reopening
 * it needs no requests, and the posts left out stay left out.
 */
export const resumeModule: PfdModule = {
  id: 'resume',
  name: 'Resume interrupted tasks',
  description: 'Offers to continue a task, or to reopen a collected post list, after the page was closed or reloaded.',
  group: 'tools',
  section: 'history',
  pages: 'any',
  requires: ['history'],
  setup() {
    const storage = getPlatform().storage;
    let offered = false;
    jobEvents.on('job', (job) => {
      if (!job) return;
      void storage.set(RESUME_KEY, { source: job.source, label: job.label, at: Date.now() } satisfies ResumeRecord);
      job.on('listed', () => {
        const { items, excluded } = job.pendingList;
        if (!items.length) return;
        const record: ResumeRecord = { source: { kind: 'listed', items: slim(items) }, label: job.label, at: Date.now(), mode: 'collect', excluded };
        void storage.set(RESUME_KEY, record);
      });
      job.on('finish', () => void storage.remove(RESUME_KEY));
    });
    void storage.get<ResumeRecord>(RESUME_KEY).then((record) => {
      if (!record || offered || isBusy()) return;
      offered = true;
      // Older than a week: probably not wanted any more
      if (Date.now() - record.at > 7 * 86400_000) return void storage.remove(RESUME_KEY);
      const isList = record.mode === 'collect' && record.source.kind === 'listed';
      toast({
        title: isList ? t('resume.listTitle') : t('resume.title'),
        description: isList && record.source.kind === 'listed' ? t('resume.listDescription', { label: record.label, count: record.source.items.length }) : record.label,
        duration: 0,
        action: {
          label: isList ? t('resume.openList') : t('resume.continue'),
          onClick: () =>
            void startJob(record.source, record.label, { onlyNew: false, dedup: true, ...(isList ? { mode: 'collect' as const } : {}) }).then((job) => {
              if (!job || job === 'cancelled' || !record.excluded?.length) return;
              const excluded = record.excluded;
              let applied = false;
              job.on('listed', () => {
                if (applied) return;
                applied = true;
                job.setIncluded(excluded, false);
              });
            }),
        },
      });
    });
  },
};

// ---- notify ------------------------------------------------------------------------------------

const TITLE_PREFIX = /^\[↓[^\]]*\] /;

export const notifyModule: PfdModule = {
  id: 'notify',
  name: 'Notifications',
  description: 'A desktop notification when a task ends, and progress in the tab title.',
  group: 'interface',
  section: 'interface',
  pages: 'any',
  settings: [
    { key: 'desktop', type: 'boolean', default: true, label: 'Desktop notification when a task ends' },
    { key: 'onlyHidden', type: 'boolean', default: true, label: 'Only when the tab is in the background', visibleIf: (get) => get('desktop') === true },
    { key: 'title', type: 'boolean', default: true, label: 'Progress in the tab title' },
  ],
  setup(ctx) {
    let off: (() => void) | null = null;
    let frame = 0;
    const paintTitle = (job: Job | null) => {
      const clean = document.title.replace(TITLE_PREFIX, '');
      if (!job || !isBusy() || !ctx.settings.get('title')) {
        if (clean !== document.title) document.title = clean;
        return;
      }
      const f = job.state.files;
      const prefix = `[↓ ${f.done + f.skipped + f.failed}/${f.total}] `;
      if (document.title !== prefix + clean) document.title = prefix + clean;
    };
    jobEvents.on('job', (job) => {
      off?.();
      off = null;
      paintTitle(job);
      if (!job) return;
      const a = job.on('change', () => {
        if (frame) return;
        frame = window.setTimeout(() => {
          frame = 0;
          paintTitle(currentJob());
        }, 500);
      });
      const b = job.on('finish', (state) => {
        paintTitle(null);
        if (!ctx.settings.get('desktop') || (ctx.settings.get('onlyHidden') && !document.hidden)) return;
        if (state.phase !== 'done') return;
        getPlatform().notify(
          t('notify.done'),
          t('job.finished', { done: state.files.done, skipped: state.files.skipped, failed: state.files.failed }),
        );
      });
      off = () => {
        a();
        b();
      };
    });
    // Fanbox rewrites the title on navigation; put the prefix back
    new MutationObserver(() => paintTitle(currentJob())).observe(document.querySelector('title') ?? document.head, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  },
};

// ---- fan card ----------------------------------------------------------------------------------

/**
 * Fan card: drawn the way Fanbox draws it (reverse-engineered by the original author), from the
 * plan cover, the plan, your name and the start date, then saved as PNG.
 */
const W = 1280;
const H = 800;
const FONT =
  'Arial, BlinkMacSystemFont, Segoe UI, Roboto, Oxygen, Ubuntu, Cantarell, Droid Sans, Helvetica Neue, Hiragino Kaku Gothic ProN, Meiryo, sans-serif';

async function loadImage(source: Blob | string): Promise<HTMLImageElement> {
  const url = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image failed to load'));
      img.src = url;
    });
  } finally {
    if (typeof source !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function truncate(ctx: CanvasRenderingContext2D, text: string, size: number, max: number): string {
  ctx.font = `${size}px ${FONT}`;
  if (ctx.measureText(text).width <= max) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(cut + '...').width > max) cut = cut.slice(0, -1);
  return cut + '...';
}

function outlined(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  align: CanvasTextAlign,
  weight: 'normal' | 'bold' = 'normal',
): number {
  ctx.textAlign = align;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.globalCompositeOperation = 'multiply';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#bbb';
  ctx.strokeText(text, x, y);
  ctx.lineWidth = 4;
  ctx.strokeText(text, x + 2, y + 2);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#fff';
  ctx.fillText(text, x, y);
  return ctx.measureText(text).width;
}

function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement): void {
  const ratio = W / H;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (img.width / img.height > ratio) {
    sw = img.height * ratio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / ratio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
}

interface CardData {
  background: string;
  title: string;
  fee: number;
  creator: string;
  name: string;
  since: string;
}

async function drawCard(data: CardData, showName: boolean): Promise<Blob> {
  const platform = getPlatform();
  const [mask, light, dark, bg] = await Promise.all([
    platform.fetchBlob(platform.assetUrl('images/cardMask.png')).then(loadImage),
    loadImage(LOGO_LIGHT),
    loadImage(LOGO_DARK),
    platform.fetchBlob(data.background).then(loadImage),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  cover(ctx, bg);

  const right = W - 96;
  let y = 96;
  outlined(ctx, truncate(ctx, data.title, 32, right - W / 3), right, y, 32, 'right', 'bold');
  y += 64;
  let x = right;
  x -= outlined(ctx, 'month', x, y, 40, 'right') + 8;
  x -= outlined(ctx, '/', x, y, 40, 'right') + 8;
  x -= outlined(ctx, 'JPY', x, y, 40, 'right') + 16;
  outlined(ctx, new Intl.NumberFormat('ja-JP').format(data.fee), x, y, 56, 'right');

  const left = 96;
  y = H - 64;
  const since = new Date(data.since).toLocaleDateString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\//g, '.');
  outlined(ctx, since, left, y, 48, 'left');
  outlined(ctx, 'SINCE', left, y - 56, 32, 'left');
  y -= 80;
  outlined(ctx, truncate(ctx, showName ? data.name : '＊＊＊＊', 48, W / 2 - left), left, y - 56, 48, 'left');
  outlined(ctx, 'NAME', left, y - 112, 32, 'left');

  // Logo: dark on light backgrounds, light otherwise
  const lx = W - 64 - 400;
  const ly = H - 64 - 54;
  const pixels = ctx.getImageData(lx, ly, 400, 54).data;
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 3 < pixels.length; i += 16) {
    sum += (pixels[i]! + pixels[i + 1]! + pixels[i + 2]!) / 3;
    count++;
  }
  ctx.drawImage(sum / count > 210 ? dark : light, lx, ly, 400, 54);

  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0, W, H);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('canvas'))), 'image/png'));
}

let cardBusy = false;

async function saveCards(creatorIds: string[] | null): Promise<void> {
  if (cardBusy) return void toast({ title: t('fanCard.busy'), variant: 'warning' });
  cardBusy = true;
  const api = getApi();
  const showName = getModuleSetting<boolean>('fanCard', 'showName');
  const progress = toast({ title: t('fanCard.working'), variant: 'loading', duration: 0 });
  let saved = 0;
  let failed = 0;
  try {
    const ids = creatorIds ?? (await api.supportingPlans()).map((plan) => plan.creatorId);
    if (!ids.length) {
      progress.update({ title: t('fanCard.none'), variant: 'warning', duration: 5000 });
      return;
    }
    for (const [i, creatorId] of ids.entries()) {
      progress.update({ description: `${i + 1} / ${ids.length} · ${creatorId}` });
      try {
        const info = await api.supportInfo(creatorId);
        const data: CardData = {
          background: info.plan.coverImageUrl || info.supporterCardImageUrl,
          title: info.plan.title,
          fee: info.plan.fee,
          creator: info.plan.user.name,
          name: info.supportTransactions[0]?.supporter.name ?? '',
          since: info.supportStartDatetime,
        };
        const blob = await drawCard(data, showName);
        const creator = safeName(data.creator);
        const result = await getPlatform().download({ blob, filename: `fanbox/${creator}/fancard-${creator}.png`, conflict: 'uniquify' });
        if (result.ok) saved++;
        else failed++;
      } catch (error) {
        failed++;
        const notSupporter = error instanceof ApiError && error.kind === 'gone';
        toast({ title: notSupporter ? t('fanCard.notSupporter', { creator: creatorId }) : t('fanCard.failed', { creator: creatorId }), variant: 'destructive' });
      }
      // Images come from the CDN; the API calls themselves already wait in the gate
      if (i < ids.length - 1) await sleep(300);
    }
    progress.update({ title: t('fanCard.done', { count: saved }), description: failed ? t('fanCard.failedCount', { count: failed }) : '', variant: failed && !saved ? 'destructive' : 'success', duration: 6000 });
  } catch {
    progress.update({ title: t('fanCard.listFailed'), variant: 'destructive', duration: 6000 });
  } finally {
    cardBusy = false;
  }
}

export const fanCardModule: PfdModule = {
  id: 'fanCard',
  name: 'Fan cards',
  description: 'Saves the supporter card of creators you support, as Fanbox shows it.',
  group: 'tools',
  section: 'content',
  pages: ['creator', 'posts', 'post', 'tag', 'home', 'supporting', 'other'],
  settings: [{ key: 'showName', type: 'boolean', default: true, label: 'Show my name on the card' }],
  setup() {
    registerAction({
      id: 'fanCard',
      modes: false,
      moduleId: 'fanCard',
      pages: ['creator', 'posts', 'post', 'tag', 'other'],
      order: 70,
      icon: 'star',
      style: 'secondary',
      available: (page) => !!page.creatorId,
      title: () => t('action.fanCard.title'),
      description: () => t('action.fanCard.description'),
      run: (page) => saveCards([page.creatorId!]),
    });
    registerAction({
      id: 'fanCards',
      modes: false,
      moduleId: 'fanCard',
      pages: ['home', 'supporting'],
      order: 70,
      icon: 'star',
      style: 'secondary',
      title: () => t('action.fanCards.title'),
      description: () => t('action.fanCards.description'),
      run: () => {
        togglePanel(false);
        return saveCards(null);
      },
    });
  },
};
