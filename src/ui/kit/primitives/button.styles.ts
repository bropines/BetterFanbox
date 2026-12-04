import { css } from '../../../utils/cssBuilder';

const mix = (color: string, pct: number) => `color-mix(in srgb, var(${color}) ${pct}%, transparent)`;

export const buttonStyles = css({
  '.pfd-ui-btn': {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
    height: '36px',
    padding: '0 16px',
    borderRadius: 'calc(var(--pfd-radius) - 2px)',
    border: '1px solid transparent',
    fontSize: '14px',
    fontWeight: 500,
    lineHeight: 1,
    whiteSpace: 'nowrap',
    textDecoration: 'none',
    userSelect: 'none',
    cursor: 'pointer',
    transition: 'background-color 0.15s, color 0.15s, border-color 0.15s, opacity 0.15s',
  },
  '.pfd-ui-btn:disabled, .pfd-ui-btn[aria-disabled="true"]': { opacity: 0.5, pointerEvents: 'none' },
  '.pfd-ui-btn[data-loading]': { opacity: 0.7 },
  '.pfd-ui-btn--default': {
    background: 'var(--pfd-primary)',
    color: 'var(--pfd-primary-foreground)',
    boxShadow: '0 1px 2px rgba(0,0,0,0.1)',
  },
  '.pfd-ui-btn--default:hover': { background: mix('--pfd-primary', 90) },
  '.pfd-ui-btn--secondary': { background: 'var(--pfd-secondary)', color: 'var(--pfd-secondary-foreground)' },
  '.pfd-ui-btn--secondary:hover': { background: mix('--pfd-secondary', 80) },
  '.pfd-ui-btn--outline': {
    background: 'var(--pfd-background)',
    color: 'var(--pfd-foreground)',
    borderColor: 'var(--pfd-input)',
    boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
  },
  '.pfd-ui-btn--outline:hover, .pfd-ui-btn--ghost:hover': {
    background: 'var(--pfd-accent)',
    color: 'var(--pfd-accent-foreground)',
  },
  '.pfd-ui-btn--ghost': { background: 'transparent', color: 'var(--pfd-foreground)' },
  '.pfd-ui-btn--destructive': {
    background: 'var(--pfd-destructive)',
    color: 'var(--pfd-destructive-foreground)',
  },
  '.pfd-ui-btn--destructive:hover': { background: mix('--pfd-destructive', 90) },
  '.pfd-ui-btn--link': {
    background: 'transparent',
    color: 'var(--pfd-primary)',
    textUnderlineOffset: '4px',
    padding: '0 4px',
  },
  '.pfd-ui-btn--link:hover': { textDecoration: 'underline' },
  '.pfd-ui-btn--size-sm': { height: '32px', padding: '0 12px', fontSize: '13px', gap: '6px' },
  '.pfd-ui-btn--size-lg': { height: '40px', padding: '0 32px' },
  '.pfd-ui-btn--size-icon': { width: '36px', padding: 0 },
  '.pfd-ui-btn__spinner + .pfd-ui-icon': { display: 'none' },
});
