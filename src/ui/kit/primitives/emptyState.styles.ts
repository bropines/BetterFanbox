import { css } from '../../../utils/cssBuilder';

export const emptyStateStyles = css({
  '.pfd-ui-empty': {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
    padding: '32px 24px',
    border: '1px dashed var(--pfd-border)',
    borderRadius: 'var(--pfd-radius)',
    textAlign: 'center',
  },
  '.pfd-ui-empty__icon': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '48px',
    height: '48px',
    marginBottom: '8px',
    borderRadius: '9999px',
    background: 'var(--pfd-muted)',
    color: 'var(--pfd-muted-foreground)',
  },
  '.pfd-ui-empty__icon svg.pfd-ui-icon': { width: '24px', height: '24px' },
  '.pfd-ui-empty__title': { fontSize: '16px', fontWeight: 600 },
  '.pfd-ui-empty__description': { maxWidth: '360px', fontSize: '14px', color: 'var(--pfd-muted-foreground)' },
  '.pfd-ui-empty__action': { marginTop: '8px' },
});
