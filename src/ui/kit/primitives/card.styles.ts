import { css } from '../../../utils/cssBuilder';

export const cardStyles = css({
  '.pfd-ui-card': {
    display: 'flex',
    flexDirection: 'column',
    border: '1px solid var(--pfd-border)',
    borderRadius: 'calc(var(--pfd-radius) + 4px)',
    background: 'var(--pfd-card)',
    color: 'var(--pfd-card-foreground)',
    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
  },
  '.pfd-ui-card__header': {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '12px',
    padding: '24px',
  },
  '.pfd-ui-card__heading': { display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0 },
  '.pfd-ui-card__title': { fontSize: '16px', fontWeight: 600, lineHeight: 1.2, letterSpacing: '-0.01em' },
  '.pfd-ui-card__description': { fontSize: '14px', color: 'var(--pfd-muted-foreground)' },
  '.pfd-ui-card__content': { padding: '0 24px 24px' },
  '.pfd-ui-card__footer': { display: 'flex', alignItems: 'center', gap: '8px', padding: '0 24px 24px' },
  '.pfd-ui-card > .pfd-ui-card__content:first-child': { paddingTop: '24px' },
});
