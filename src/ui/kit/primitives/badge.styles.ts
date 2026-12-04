import { css } from '../../../utils/cssBuilder';

const tint = (color: string) => ({
  background: `color-mix(in srgb, var(${color}) 15%, transparent)`,
  color: `var(${color})`,
  borderColor: `color-mix(in srgb, var(${color}) 30%, transparent)`,
});

export const badgeStyles = css({
  '.pfd-ui-badge': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '2px 10px',
    border: '1px solid transparent',
    borderRadius: 'calc(var(--pfd-radius) - 2px)',
    fontSize: '12px',
    fontWeight: 600,
    lineHeight: '16px',
    whiteSpace: 'nowrap',
  },
  '.pfd-ui-badge svg.pfd-ui-icon': { width: '12px', height: '12px' },
  '.pfd-ui-badge--default': { background: 'var(--pfd-primary)', color: 'var(--pfd-primary-foreground)' },
  '.pfd-ui-badge--secondary': { background: 'var(--pfd-secondary)', color: 'var(--pfd-secondary-foreground)' },
  '.pfd-ui-badge--outline': { borderColor: 'var(--pfd-border)', color: 'var(--pfd-foreground)' },
  '.pfd-ui-badge--destructive': {
    background: 'var(--pfd-destructive)',
    color: 'var(--pfd-destructive-foreground)',
  },
  '.pfd-ui-badge--success': tint('--pfd-success'),
  '.pfd-ui-badge--warning': tint('--pfd-warning'),
});
