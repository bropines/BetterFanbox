import { el } from '../../../utils/dom';
import type { IconName } from '../../icons';
import { cx, kitIcon, type Child } from '../utils';

export interface EmptyStateOptions {
  title: string;
  description?: string;
  icon?: IconName;
  /** Usually a button(). */
  action?: Child;
  className?: string;
}

export function emptyState(options: EmptyStateOptions): HTMLDivElement {
  return el('div', { className: cx('pfd-ui-empty', options.className) }, [
    options.icon ? el('div', { className: 'pfd-ui-empty__icon' }, [kitIcon(options.icon)]) : null,
    el('p', { className: 'pfd-ui-empty__title', textContent: options.title }),
    options.description ? el('p', { className: 'pfd-ui-empty__description', textContent: options.description }) : null,
    options.action ? el('div', { className: 'pfd-ui-empty__action' }, [options.action]) : null,
  ]);
}
