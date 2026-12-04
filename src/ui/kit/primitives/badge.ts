import { el } from '../../../utils/dom';
import type { IconName } from '../../icons';
import { cx, kitIcon } from '../utils';

export type BadgeVariant = 'default' | 'secondary' | 'outline' | 'destructive' | 'success' | 'warning';

export interface BadgeOptions {
  text: string;
  variant?: BadgeVariant;
  icon?: IconName;
  /** Extra classes for the icon, e.g. "pfd-ui-spin". */
  iconClassName?: string;
  title?: string;
  className?: string;
}

export function badge(options: BadgeOptions): HTMLSpanElement {
  const node = el('span', {
    className: cx('pfd-ui-badge', `pfd-ui-badge--${options.variant ?? 'default'}`, options.className),
  }, [options.icon ? kitIcon(options.icon, options.iconClassName) : null, options.text]);
  if (options.title) node.title = options.title;
  return node;
}
