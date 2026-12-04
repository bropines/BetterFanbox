import { clearPostCache, postCacheSize } from '../api/cache';
import { namingFromSettings } from '../app/jobs';
import {
  getModuleSetting,
  getModules,
  isModuleEnabled,
  onRegistryChange,
  setModuleEnabled,
  setModuleSetting,
} from '../core/registry';
import { exportSettings, replaceSettings } from '../core/settings';
import type { ModuleGroup, PfdModule, SectionId, SettingDef, SettingValue } from '../core/types';
import { formatNumber, onLanguageChange, t, tx } from '../i18n';
import { getPlatform } from '../platform';
import { clearHistory, exportHistory, historyStats, importHistory, loadHistory } from '../services/history';
import { buildFileName, TOKENS } from '../services/naming';
import { el } from '../utils/dom';
import { badge, button, dialog, input, kitIcon, select, switchControl, tabs, textarea, toast } from './kit';

const SECTIONS: SectionId[] = ['general', 'download', 'content', 'naming', 'filters', 'history', 'interface'];
const GROUPS: ModuleGroup[] = ['core', 'download', 'content', 'tools', 'interface'];

const modName = (m: PfdModule) => tx(`mod.${m.id}.name`, m.name);
const modDesc = (m: PfdModule) => (m.description ? tx(`mod.${m.id}.description`, m.description) : '');
import { colorPicker } from './colorPicker';
import { activeTokenField, tokenField } from './tokenField';
import { ACCENTS, PRESETS } from '../services/siteTheme';

/** Ready colours in the picker: the accents, the palette accents, white and black. */
const COLOR_SWATCHES = [...Object.values(ACCENTS), '#ff6f91', ...PRESETS.map((p) => p.accent), '#ffffff', '#000000'];

const setLabel = (m: PfdModule, s: SettingDef) => tx(`mod.${m.id}.setting.${s.key}`, s.label);
const setHint = (m: PfdModule, s: SettingDef) => (s.hint ? tx(`mod.${m.id}.setting.${s.key}.hint`, s.hint) : '');

const showAdvanced = () => getModuleSetting<boolean>('core', 'showAdvanced');

function visible(m: PfdModule, s: SettingDef): boolean {
  if (s.advanced && !showAdvanced()) return false;
  return s.visibleIf ? s.visibleIf((key) => getModuleSetting(m.id, key)) : true;
}

function control(m: PfdModule, s: SettingDef, rerender: () => void): HTMLElement {
  const value = getModuleSetting(m.id, s.key);
  const set = (v: SettingValue) => {
    setModuleSetting(m.id, s.key, v);
    // Settings that show or hide others, or have examples and previews, redraw the list
    if (m.settings?.some((o) => o.visibleIf || o.optionHints) || m.settingsExtra || s.key === 'showAdvanced') rerender();
  };
  switch (s.type) {
    case 'boolean':
      return switchControl({ checked: value as boolean, ariaLabel: setLabel(m, s), onChange: (on) => set(on) });
    case 'number': {
      const node = input({
        type: 'number',
        value: String(value),
        ...(s.min !== undefined ? { min: s.min } : {}),
        ...(s.max !== undefined ? { max: s.max } : {}),
        step: s.step ?? 1,
        ariaLabel: setLabel(m, s),
        onChange: (v) => {
          set(Number(v));
          node.value = String(getModuleSetting(m.id, s.key));
        },
      });
      return node;
    }
    case 'select':
      if (s.optionPreview) return optionTiles(m, s, value as string, set);
      return select({
        value: value as string,
        ariaLabel: setLabel(m, s),
        options: (s.options ?? []).map((o) => ({ value: o.value, label: tx(`mod.${m.id}.setting.${s.key}.option.${o.value}`, o.label) })),
        onChange: (v) => set(v),
      });
    case 'list':
      return textarea({
        value: (value as string[]).join('\n'),
        rows: 3,
        placeholder: s.placeholder ?? t('settings.listPlaceholder'),
        ariaLabel: setLabel(m, s),
        onChange: (v) => set(v.split(/[\n,]/).map((x) => x.trim()).filter(Boolean)),
      });
    case 'color':
      return colorPicker({
        value: String(value),
        ariaLabel: setLabel(m, s),
        swatches: COLOR_SWATCHES,
        // Live while picking; the list redraws once, when the picker closes
        onInput: (hex) => setModuleSetting(m.id, s.key, hex),
        onChange: (hex) => set(hex),
      });
    case 'code': {
      const node = textarea({
        value: String(value),
        rows: 6,
        placeholder: s.placeholder ?? '',
        ariaLabel: setLabel(m, s),
        onChange: (v) => set(v),
      });
      node.classList.add('pfd-set__code');
      node.spellcheck = false;
      return node;
    }
    case 'date': {
      const node = input({ value: value as string, ariaLabel: setLabel(m, s), onChange: (v) => set(v) });
      node.type = 'date';
      return node;
    }
    case 'template':
      // Saved without a redraw: the list redraw would take the focus away mid-edit (the preview listens itself)
      return tokenField({
        value: String(value),
        ariaLabel: setLabel(m, s),
        labels: {
          separator: t('template.separator'),
          remove: t('template.remove'),
          addText: t('template.addText'),
          asText: t('template.asText'),
          asBlocks: t('template.asBlocks'),
        },
        describe: (token) => tokenTitle(token),
        onChange: (v) => setModuleSetting(m.id, s.key, v),
      }).element;
    case 'text':
    default:
      return input({ value: String(value), placeholder: s.placeholder ?? '', ariaLabel: setLabel(m, s), onChange: (v) => set(v) });
  }
}

/** Options as tiles with an example each (colours, sizes, corners), as a radio group. */
function optionTiles(m: PfdModule, s: SettingDef, value: string, set: (v: SettingValue) => void): HTMLElement {
  const group = el('div', { className: 'pfd-tiles', role: 'radiogroup' });
  group.setAttribute('aria-label', setLabel(m, s));
  for (const o of s.options ?? []) {
    const label = tx(`mod.${m.id}.setting.${s.key}.option.${o.value}`, o.label);
    const tile = el('button', { type: 'button', className: 'pfd-tile', role: 'radio', title: label }, [
      el('span', { className: 'pfd-tile__sample' }, [s.optionPreview!(o.value)]),
      el('span', { className: 'pfd-tile__label' }, [label]),
    ]);
    tile.setAttribute('aria-checked', String(o.value === value));
    tile.addEventListener('click', () => {
      for (const other of group.querySelectorAll('.pfd-tile')) other.setAttribute('aria-checked', String(other === tile));
      set(o.value);
    });
    group.append(tile);
  }
  return group;
}

/** The example for the chosen option of a select, if the setting has them. */
function optionHint(m: PfdModule, s: SettingDef): string {
  const value = String(getModuleSetting(m.id, s.key));
  const english = s.optionHints?.[value];
  return english ? tx(`mod.${m.id}.setting.${s.key}.option.${value}.hint`, english) : '';
}

function settingRow(m: PfdModule, s: SettingDef, rerender: () => void): HTMLElement {
  const stacked = s.type === 'list' || s.type === 'text' || s.type === 'template' || s.type === 'code' || !!s.optionPreview;
  const ctl = control(m, s, rerender);
  const hint = setHint(m, s);
  const example = optionHint(m, s);
  const row = el('div', { className: `pfd-set${stacked ? ' pfd-set--stack' : ''}` }, [
    el('div', { className: 'pfd-set__label' }, [setLabel(m, s)]),
    el('div', { className: 'pfd-set__control' }, [ctl, s.unit ? el('span', { className: 'pfd-set__unit' }, [tx(`unit.${s.unit}`, s.unit)]) : null]),
    hint ? el('div', { className: 'pfd-set__hint' }, [hint]) : null,
    example ? el('div', { className: 'pfd-set__example' }, [example]) : null,
  ]);
  if (s.advanced) row.dataset.advanced = t('settings.advancedBadge');
  return row;
}

/** One module: name, description, switch, then its settings. */
function moduleGroup(m: PfdModule, rerender: () => void, extra?: () => HTMLElement | null): HTMLElement {
  const on = isModuleEnabled(m.id);
  const list = el('div', { className: 'pfd-settings__list' });
  const fill = () => {
    list.replaceChildren(...(m.settings ?? []).filter((s) => visible(m, s)).map((s) => settingRow(m, s, fill)));
    const more = extra?.();
    if (more) list.append(more);
  };
  fill();
  const head = el('div', { className: 'pfd-group__head' }, [el('div', { className: 'pfd-group__title' }, [modName(m)])]);
  if (!m.locked) {
    head.append(
      switchControl({
        checked: on,
        ariaLabel: modName(m),
        onChange: (checked) => {
          setModuleEnabled(m.id, checked);
          rerender();
        },
      }),
    );
  }
  const node = el('div', { className: 'pfd-group' }, [head, modDesc(m) ? el('div', { className: 'pfd-group__desc' }, [modDesc(m)]) : null]);
  if (list.childElementCount) node.append(list);
  node.dataset.off = String(!on);
  void rerender;
  return node;
}

// ---- special blocks --------------------------------------------------------------------------

/** Saved template pairs: apply one, delete one, save the current pair. */
function savedTemplates(rerender: () => void): HTMLElement {
  const read = () =>
    getModuleSetting<string[]>('naming', 'saved')
      .map((entry) => {
        try {
          const [image, file] = JSON.parse(entry) as [string, string];
          return typeof image === 'string' && typeof file === 'string' ? { image, file, entry } : null;
        } catch {
          return null;
        }
      })
      .filter((x): x is { image: string; file: string; entry: string } => !!x);
  const list = el('div', { className: 'pfd-saved' });
  const fill = () => {
    const items = read();
    list.replaceChildren(
      ...items.map(({ image, file, entry }) => {
        const use = el('button', { type: 'button', className: 'pfd-saved__use', title: t('naming.useSaved') }, [
          el('span', {}, [image]),
          image !== file ? el('small', {}, [file]) : null,
        ]);
        use.addEventListener('click', () => {
          setModuleSetting('naming', 'imageTemplate', image);
          setModuleSetting('naming', 'fileTemplate', file);
          rerender();
        });
        const del = button({
          icon: 'x',
          variant: 'ghost',
          size: 'icon',
          ariaLabel: t('naming.deleteSaved'),
          onClick: () => {
            setModuleSetting('naming', 'saved', getModuleSetting<string[]>('naming', 'saved').filter((e) => e !== entry));
            fill();
          },
        });
        return el('div', { className: 'pfd-saved__row' }, [use, del]);
      }),
    );
    if (!items.length) list.append(el('div', { className: 'pfd-set__hint' }, [t('naming.noSaved')]));
  };
  fill();
  const save = button({
    icon: 'plus',
    variant: 'outline',
    size: 'sm',
    label: t('naming.saveCurrent'),
    onClick: () => {
      const naming = namingFromSettings();
      const entry = JSON.stringify([naming.image, naming.file]);
      const saved = getModuleSetting<string[]>('naming', 'saved');
      if (!saved.includes(entry)) setModuleSetting('naming', 'saved', [...saved, entry].slice(-20));
      fill();
    },
  });
  return el('div', { className: 'pfd-set pfd-set--stack' }, [el('div', { className: 'pfd-set__label' }, [t('naming.saved')]), list, el('div', {}, [save])]);
}

/** What a token means, from the naming strings ("{user}" → "creator's name"); the token itself if unknown. */
function tokenTitle(token: string): string {
  return tx(`naming.token.${token.slice(1, -1)}`, token);
}

function namingExtra(rerender: () => void): HTMLElement {
  const preview = el('div', { className: 'pfd-preview' });
  const sample = (ext: string, name: string, index: number) => {
    const naming = namingFromSettings();
    const template = /^(jpe?g|png|gif)$/.test(ext) ? naming.image : naming.file;
    return buildFileName(
      template,
      {
        postId: '1234567',
        title: t('naming.sampleTitle'),
        name,
        ext,
        index,
        tags: ['illust', 'R-18'],
        date: '2026-08-07T19:30:00+09:00',
        taskDate: new Date(),
        fee: 500,
        user: t('naming.sampleUser'),
        creatorId: 'artist',
        uid: '11223344',
        pva: { P: 12, V: 1, A: 0 },
      },
      naming.options,
    );
  };
  const render = () => {
    const lines = [sample('png', 'aP8yJclz1jQLd8EQspyKD6uZ', 1), sample('zip', 'bonus_pack', 13)];
    preview.replaceChildren(
      ...lines.flatMap((line, i) => {
        const parts = line.split('/');
        return [
          ...parts.slice(0, -1).map((p) => el('span', {}, [p + '/'])),
          document.createTextNode(parts.at(-1) ?? ''),
          i < lines.length - 1 ? el('br') : null,
        ].filter((n): n is HTMLElement | Text => !!n);
      }),
    );
  };
  render();
  const off = onRegistryChange((e) => e.type === 'setting' && e.id === 'naming' && render());
  const chips = el(
    'div',
    { className: 'pfd-chips' },
    ['/', ...TOKENS].map((token) => {
      const sep = token === '/';
      const chip = el('button', { type: 'button', className: `pfd-chip${sep ? ' pfd-chip--sep' : ''}`, title: sep ? t('template.separatorHint') : tokenTitle(token) }, [sep ? t('template.separatorChip') : token]);
      // Click adds it to the template field used last; Ctrl/Cmd+click copies it
      chip.addEventListener('pointerdown', (e) => e.preventDefault());
      chip.addEventListener('click', (e) => {
        const field = e.ctrlKey || e.metaKey ? null : activeTokenField();
        if (field) {
          field.insert(token);
          return;
        }
        void navigator.clipboard?.writeText(token);
        toast({ title: t('naming.copied', { token }), variant: 'success', duration: 1500 });
      });
      return chip;
    }),
  );
  const root = el('div', { className: 'pfd-set pfd-set--stack' }, [
    el('div', { className: 'pfd-set__label' }, [t('naming.tokens')]),
    el('div', { className: 'pfd-set__hint' }, [t('naming.tokensHint')]),
    chips,
    el('div', { className: 'pfd-set__label' }, [t('naming.preview')]),
    preview,
    savedTemplates(rerender),
  ]);
  // Detach the listener when the dialog closes (the node leaves the DOM)
  new MutationObserver((_, obs) => {
    if (!root.isConnected) {
      off();
      obs.disconnect();
    }
  }).observe(document.body, { childList: true });
  return root;
}

function saveJson(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  void getPlatform().download({ blob, filename, conflict: 'uniquify' });
}

function pickJson(): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const file = el('input', { type: 'file', accept: '.json,application/json' });
    file.addEventListener('change', async () => {
      try {
        const text = await file.files?.[0]?.text();
        resolve(text ? JSON.parse(text) : null);
      } catch (error) {
        reject(error);
      }
    });
    file.click();
  });
}

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');

function historyExtra(): HTMLElement {
  const stats = el('div', { className: 'pfd-set__hint' });
  const refresh = async () => {
    await loadHistory();
    const s = historyStats();
    const cache = await postCacheSize();
    stats.textContent = t('history.stats', { files: formatNumber(s.files), posts: formatNumber(s.posts), cache: formatNumber(cache) });
  };
  void refresh();
  const row = el('div', { className: 'pfd-row' }, [
    button({
      label: t('history.export'),
      icon: 'download',
      variant: 'outline',
      size: 'sm',
      onClick: async () => saveJson(await exportHistory(), `fanbox-history-${stamp()}.json`),
    }),
    button({
      label: t('history.import'),
      icon: 'folder-open',
      variant: 'outline',
      size: 'sm',
      onClick: async () => {
        try {
          const added = await importHistory(await pickJson());
          toast({ title: t('history.imported', { count: added }), variant: 'success' });
          void refresh();
        } catch {
          toast({ title: t('history.importFailed'), variant: 'destructive' });
        }
      },
    }),
    button({
      label: t('history.clear'),
      icon: 'trash-2',
      variant: 'outline',
      size: 'sm',
      onClick: async () => {
        if (!window.confirm(t('history.clearConfirm'))) return;
        await clearHistory();
        toast({ title: t('history.cleared'), variant: 'success' });
        void refresh();
      },
    }),
    button({
      label: t('history.clearCache'),
      icon: 'refresh-cw',
      variant: 'ghost',
      size: 'sm',
      onClick: async () => {
        await clearPostCache();
        void refresh();
      },
    }),
  ]);
  return el('div', { className: 'pfd-set pfd-set--stack' }, [el('div', { className: 'pfd-set__label' }, [t('history.data')]), stats, row]);
}

function aboutTab(): HTMLElement {
  const repo = 'https://github.com/bropines/BetterFanbox';
  return el('div', { className: 'pfd-about' }, [
    el('div', {}, [
      el('b', {}, ['BetterFanbox ']),
      badge({ text: __PFD_VERSION__, variant: 'secondary' }),
      ' ',
      badge({ text: getPlatform().kind === 'extension' ? t('about.extension') : t('about.userscript'), variant: 'outline' }),
    ]),
    el('p', {}, [t('about.text')]),
    el('p', {}, [
      t('about.credits'),
      ' ',
      el('a', { href: 'https://github.com/xuejianxianzun/PixivFanboxDownloader', target: '_blank', rel: 'noreferrer' }, ['xuejianxianzun/PixivFanboxDownloader']),
    ]),
    el('p', {}, [el('a', { href: repo, target: '_blank', rel: 'noreferrer' }, [repo]), ' · GPL-3.0-or-later']),
    el('div', { className: 'pfd-row' }, [
      button({ label: t('about.exportSettings'), icon: 'download', variant: 'outline', size: 'sm', onClick: () => saveJson(exportSettings(), `fanbox-settings-${stamp()}.json`) }),
      button({
        label: t('about.importSettings'),
        icon: 'folder-open',
        variant: 'outline',
        size: 'sm',
        onClick: async () => {
          try {
            const data = await pickJson();
            if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('bad file');
            replaceSettings(data as Record<string, SettingValue>);
            toast({ title: t('about.imported'), variant: 'success' });
          } catch {
            toast({ title: t('about.importFailed'), variant: 'destructive' });
          }
        },
      }),
      button({
        label: t('about.reset'),
        icon: 'rotate-ccw',
        variant: 'ghost',
        size: 'sm',
        onClick: () => {
          if (!window.confirm(t('about.resetConfirm'))) return;
          replaceSettings({});
          toast({ title: t('about.resetDone'), variant: 'success' });
        },
      }),
    ]),
  ]);
}

function modulesTab(rerender: () => void): HTMLElement {
  const root = el('div', {});
  for (const group of GROUPS) {
    const mods = getModules().filter((m) => m.group === group);
    if (!mods.length) continue;
    root.append(el('div', { className: 'pfd-panel__section-title', style: { margin: '14px 0 8px' } }, [t(`modules.group.${group}`)]));
    for (const m of mods) {
      const node = el('div', { className: 'pfd-group' }, [
        el('div', { className: 'pfd-group__head' }, [
          el('div', { className: 'pfd-group__title' }, [modName(m)]),
          m.locked
            ? badge({ text: t('modules.always'), variant: 'secondary' })
            : switchControl({
                checked: isModuleEnabled(m.id),
                ariaLabel: modName(m),
                onChange: (on) => {
                  setModuleEnabled(m.id, on);
                  rerender();
                },
              }),
        ]),
        modDesc(m) ? el('div', { className: 'pfd-group__desc' }, [modDesc(m)]) : null,
        m.requires?.length
          ? el('div', { className: 'pfd-group__desc' }, [
              t('modules.requires', { list: m.requires.map((id) => modName(getModules().find((x) => x.id === id)!)).join(', ') }),
            ])
          : null,
      ]);
      root.append(node);
    }
  }
  return root;
}

function sectionContent(section: SectionId, rerender: () => void): HTMLElement {
  const root = el('div', {});
  for (const m of getModules().filter((x) => x.section === section)) {
    const extra = m.id === 'naming' ? () => namingExtra(rerender) : m.id === 'history' ? historyExtra : m.settingsExtra ? () => m.settingsExtra!(rerender) : undefined;
    root.append(moduleGroup(m, rerender, extra));
  }
  return root;
}

function searchResults(query: string, rerender: () => void): HTMLElement {
  const q = query.toLowerCase();
  const root = el('div', {});
  for (const m of getModules()) {
    const name = modName(m);
    const hits = (m.settings ?? []).filter(
      (s) => visible(m, s) && `${setLabel(m, s)} ${setHint(m, s)} ${name}`.toLowerCase().includes(q),
    );
    const moduleHit = `${name} ${modDesc(m)}`.toLowerCase().includes(q);
    if (!hits.length && !moduleHit) continue;
    const group = moduleGroup(m, rerender);
    const list = group.querySelector('.pfd-settings__list');
    if (list && !moduleHit) list.replaceChildren(...hits.map((s) => settingRow(m, s, rerender)));
    root.append(group);
  }
  if (!root.childElementCount) root.append(el('div', { className: 'pfd-empty-search' }, [t('settings.noResults', { query })]));
  return root;
}

let openDialog: ReturnType<typeof dialog> | null = null;

export function openSettings(tab: string = 'general'): void {
  openDialog?.close();
  let currentTab = tab;
  let query = '';
  const holder = el('div', {});
  const search = input({
    type: 'search',
    placeholder: t('settings.search'),
    ariaLabel: t('settings.search'),
    onInput: (v) => {
      query = v.trim();
      render();
    },
  });

  const render = () => {
    const scroll = holder.parentElement?.scrollTop ?? 0;
    if (query) {
      holder.replaceChildren(searchResults(query, render));
      return;
    }
    const items = [
      ...SECTIONS.filter((s) => getModules().some((m) => m.section === s)).map((s) => ({
        value: s,
        label: t(`settings.tab.${s}`),
        content: () => sectionContent(s, render),
      })),
      { value: 'modules', label: t('settings.tab.modules'), content: () => modulesTab(render) },
      { value: 'about', label: t('settings.tab.about'), content: aboutTab },
    ];
    holder.replaceChildren(tabs({ items, value: currentTab, ariaLabel: t('settings.title'), onChange: (v) => (currentTab = v) }));
    if (holder.parentElement) holder.parentElement.scrollTop = scroll;
  };

  render();
  openDialog = dialog({
    title: t('settings.title'),
    description: t('settings.description'),
    className: 'pfd-settings-dialog',
    content: [el('div', { className: 'pfd-settings' }, [el('div', { className: 'pfd-settings__search' }, [kitIcon('search'), search]), holder])],
    onClose: () => {
      offLanguage();
      openDialog = null;
    },
  });
  // A new language: redraw in place (reopening the dialog would flash its overlay)
  const dialogEl = openDialog.element;
  const offLanguage = onLanguageChange(() => {
    const title = dialogEl.querySelector('.pfd-ui-dialog__title');
    const desc = dialogEl.querySelector('.pfd-ui-dialog__description');
    if (title) title.textContent = t('settings.title');
    if (desc) desc.textContent = t('settings.description');
    dialogEl.querySelector('.pfd-ui-dialog__close')?.setAttribute('aria-label', t('common.close'));
    search.placeholder = t('settings.search');
    search.setAttribute('aria-label', t('settings.search'));
    render();
  });
  openDialog.open();
}
