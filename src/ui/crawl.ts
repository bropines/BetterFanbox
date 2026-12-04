import { scopeSettings } from '../app/jobs';
import { getModuleSetting, isModuleEnabled, setModuleSetting } from '../core/registry';
import { formatNumber, t } from '../i18n';
import { getPlatform } from '../platform';
import type { Job, ListedPost } from '../services/job';
import { daysAgo, isoDay, type ScopeMode } from '../services/scope';
import { el } from '../utils/dom';
import { button, checkbox, input, tooltip } from './kit';
import { openSettings } from './settings';

/**
 * The crawl part of the panel: which posts a task takes (above the actions), and the list of posts
 * found by "only list", where posts can be left out before anything downloads.
 */

const MODES: ScopeMode[] = ['all', 'date', 'id', 'count'];

const set = (key: string, value: string | number) => setModuleSetting('scope', key, value);

/** Settings filters that narrow the task besides the range (shown as a hint, with a way to change them). */
function activeFilterCount(): number {
  if (!isModuleEnabled('filters')) return 0;
  const g = (key: string) => getModuleSetting('filters', key);
  let n = 0;
  for (const type of ['image', 'music', 'video', 'compressed', 'ps', 'other']) if (g(`type.${type}`) === false) n++;
  if (g('free') === false) n++;
  if (g('paid') === false) n++;
  if (g('feeMode') !== 'off') n++;
  for (const key of ['titleMust', 'titleNot', 'nameMust', 'nameNot']) if ((g(key) as string[] | undefined)?.length) n++;
  return n;
}

function summary(): string {
  const s = scopeSettings();
  switch (s.mode) {
    case 'date':
      if (s.dateFrom && s.dateTo) return t('scope.sum.dateBoth', { from: s.dateFrom, to: s.dateTo });
      if (s.dateFrom) return t('scope.sum.dateFrom', { from: s.dateFrom });
      if (s.dateTo) return t('scope.sum.dateTo', { to: s.dateTo });
      return t('scope.sum.all');
    case 'id':
      if (s.idFrom && s.idTo) return t('scope.sum.idBoth', { from: s.idFrom, to: s.idTo });
      if (s.idFrom) return t('scope.sum.idFrom', { from: s.idFrom });
      if (s.idTo) return t('scope.sum.idTo', { to: s.idTo });
      return t('scope.sum.all');
    case 'count':
      return t('scope.sum.count', { count: s.count });
    default:
      return t('scope.sum.all');
  }
}

/** Range picker. Re-renders itself; text fields commit on change, so typing is never interrupted. */
export function scopeBlock(): HTMLElement {
  const root = el('div', { className: 'pfd-scope' });
  const render = () => {
    const s = scopeSettings();
    const seg = el(
      'div',
      { className: 'pfd-seg', role: 'group' },
      MODES.map((mode) => {
        const b = el('button', { type: 'button', className: 'pfd-seg__item' }, [t(`scope.mode.${mode}`)]);
        b.setAttribute('aria-pressed', String(s.mode === mode));
        b.addEventListener('click', () => {
          set('mode', mode);
          render();
        });
        return b;
      }),
    );
    seg.setAttribute('aria-label', t('scope.title'));

    const fields: HTMLElement[] = [];
    if (s.mode === 'date') {
      const date = (key: 'dateFrom' | 'dateTo', label: string) => {
        const node = input({ value: s[key], ariaLabel: label, onChange: (v) => (set(key, v), render()) });
        node.type = 'date';
        return node;
      };
      fields.push(
        el('div', { className: 'pfd-scope__row' }, [date('dateFrom', t('scope.from')), el('span', {}, ['—']), date('dateTo', t('scope.to'))]),
        el(
          'div',
          { className: 'pfd-scope__chips' },
          [
            [7, t('scope.preset.week')],
            [30, t('scope.preset.month')],
            [90, t('scope.preset.quarter')],
            [365, t('scope.preset.year')],
          ].map(([days, label]) => {
            const chip = el('button', { type: 'button', className: 'pfd-chip' }, [String(label)]);
            chip.addEventListener('click', () => {
              set('dateFrom', daysAgo(days as number));
              set('dateTo', isoDay(new Date()));
              render();
            });
            return chip;
          }),
        ),
      );
    } else if (s.mode === 'id') {
      const id = (key: 'idFrom' | 'idTo', label: string) =>
        input({ type: 'number', min: 0, value: s[key] ? String(s[key]) : '', placeholder: label, ariaLabel: label, onChange: (v) => (set(key, Number(v) || 0), render()) });
      fields.push(el('div', { className: 'pfd-scope__row' }, [id('idFrom', t('scope.idFrom')), el('span', {}, ['—']), id('idTo', t('scope.idTo'))]));
    } else if (s.mode === 'count') {
      const count = input({ type: 'number', min: 1, max: 10000, value: String(s.count), ariaLabel: t('scope.count'), onChange: (v) => (set('count', Math.max(1, Number(v) || 1)), render()) });
      fields.push(el('div', { className: 'pfd-scope__row' }, [count, el('span', { className: 'pfd-scope__unit' }, [t('scope.countUnit')])]));
    }

    const filters = activeFilterCount();
    const foot = el('div', { className: 'pfd-scope__foot' }, [el('span', {}, [summary()])]);
    if (filters) {
      const link = el('button', { type: 'button', className: 'pfd-link' }, [t('scope.filters', { count: filters })]);
      link.addEventListener('click', () => openSettings('filters'));
      foot.append(link);
    }
    root.replaceChildren(seg, ...fields, foot);
  };
  render();
  return root;
}

const shortDate = (value: string) => (value ? isoDay(new Date(value)) : '');

/** Date, then the file count once read, or the plan price (and a lock when your plan does not open it). */
function meta(p: ListedPost): string {
  const parts = [shortDate(p.date)];
  if (p.files !== null) parts.push(t('listed.files', { count: p.files }));
  else parts.push(p.fee ? `${formatNumber(p.fee)} ¥` : t('listed.free'));
  if (p.restricted) parts.push(t('listed.locked'));
  return parts.join(' · ');
}

/** Posts found by "only list": tick which to download. Lives inside the task card while it waits. */
export function listedView(job: Job): HTMLElement & { refresh(): void } {
  const root = el('div', { className: 'pfd-listed' }) as unknown as HTMLElement & { refresh(): void };
  let filter = '';
  const head = el('div', { className: 'pfd-listed__head' });
  const list = el('ul', { className: 'pfd-listed__list' });
  const search = input({
    type: 'search',
    placeholder: t('listed.search'),
    ariaLabel: t('listed.search'),
    onInput: (v) => {
      filter = v.trim().toLowerCase();
      renderList();
    },
  });

  const visible = () => job.listed.filter((p) => !filter || p.title.toLowerCase().includes(filter) || p.id.includes(filter));

  const renderHead = () => {
    const posts = job.listed;
    const picked = posts.filter((p) => p.included);
    const all = checkbox({
      checked: picked.length === posts.length && posts.length > 0,
      indeterminate: picked.length > 0 && picked.length < posts.length,
      ariaLabel: t('listed.all'),
      onChange: (checked) => {
        job.setIncluded(visible().map((p) => p.id), checked);
        renderList();
      },
    });
    const save = button({ icon: 'file', variant: 'ghost', size: 'icon', ariaLabel: t('listed.save'), onClick: () => saveList(job) });
    head.replaceChildren(
      all,
      el('span', { className: 'pfd-listed__count' }, [
        picked.every((p) => p.files !== null)
          ? t('listed.count', { picked: formatNumber(picked.length), total: formatNumber(posts.length), files: formatNumber(picked.reduce((n, p) => n + (p.files ?? 0), 0)) })
          : t('listed.countPosts', { picked: formatNumber(picked.length), total: formatNumber(posts.length) }),
      ]),
      tooltip(save, { text: t('listed.save') }),
    );
  };

  const renderList = () => {
    renderHead();
    const rows = visible().slice(0, 500).map((p) => {
      const box = checkbox({
        checked: p.included,
        ariaLabel: p.title,
        onChange: (checked) => {
          job.setIncluded([p.id], checked);
          const li = box.closest('li');
          if (li) li.dataset.off = String(!checked);
          renderHead();
        },
      });
      const row = el('li', { className: 'pfd-listed__row' }, [
        el('label', {}, [
          box,
          el('span', { className: 'pfd-listed__title' }, [p.title || p.id]),
          el('span', { className: 'pfd-listed__meta' }, [meta(p)]),
        ]),
      ]);
      if (!p.included) row.dataset.off = 'true';
      return row;
    });
    list.replaceChildren(...rows);
  };

  root.refresh = () => renderList();
  root.append(head, search, list);
  renderList();
  return root;
}

/** The picked posts as JSON: address, date, price, and the files of posts already read. */
function saveList(job: Job): void {
  const data = { label: job.label, savedAt: new Date().toISOString(), posts: job.listedExport() };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
  void getPlatform().download({ blob, filename: `fanbox/list ${stamp}.json`, conflict: 'uniquify' });
}
