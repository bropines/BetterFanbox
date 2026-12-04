import { isModuleEnabled } from '../core/registry';
import type { PageInfo, PageKind } from '../core/types';
import type { IconName } from '../ui/icons';
import type { DownloadMode } from '../services/job';
import { Emitter } from '../utils/emitter';

/**
 * What the panel offers on a page. Modules register actions in `setup`; the panel shows those whose
 * module is on and whose page matches, ordered by `order`.
 */
export interface PanelAction {
  id: string;
  moduleId: string;
  pages: PageKind[];
  title: () => string;
  description?: (page: PageInfo) => string;
  icon: IconName;
  /** 'hold': hold-to-confirm, for big tasks. */
  style?: 'primary' | 'secondary' | 'hold';
  order?: number;
  available?: (page: PageInfo) => boolean;
  /** mode: how to save (archive, folders, only list); absent means the user's default. */
  run: (page: PageInfo, mode?: DownloadMode) => void | Promise<unknown>;
  /** Offers the "into folders" and "only list" variants next to the main button. Default true. */
  modes?: boolean;
  /** Walks a list of posts, so the crawl range in the panel applies. */
  scoped?: boolean;
}

const actions = new Map<string, PanelAction>();
export const actionEvents = new Emitter<{ change: void }>();

export function registerAction(action: PanelAction): void {
  actions.set(action.id, action);
  actionEvents.emit('change', undefined);
}

export function actionsFor(page: PageInfo): PanelAction[] {
  return [...actions.values()]
    .filter((a) => isModuleEnabled(a.moduleId) && a.pages.includes(page.kind) && (a.available?.(page) ?? true))
    .sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
}
