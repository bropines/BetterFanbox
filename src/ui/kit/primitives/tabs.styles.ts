import { css } from '../../../utils/cssBuilder';

export const tabsStyles = css({
  '.pfd-ui-tabs': { display: 'flex', flexDirection: 'column', gap: '8px' },
  '.pfd-ui-tabs__list': {
    display: 'inline-flex',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    overflowX: 'auto',
    height: '36px',
    padding: '4px',
    borderRadius: 'var(--pfd-radius)',
    background: 'var(--pfd-muted)',
    color: 'var(--pfd-muted-foreground)',
  },
  '.pfd-ui-tabs__trigger': {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    padding: '0 12px',
    borderRadius: 'calc(var(--pfd-radius) - 2px)',
    fontSize: '14px',
    fontWeight: 500,
    whiteSpace: 'nowrap',
    transition: 'background-color 0.15s, color 0.15s',
  },
  '.pfd-ui-tabs__trigger:hover': { color: 'var(--pfd-foreground)' },
  '.pfd-ui-tabs__trigger[aria-selected="true"]': {
    background: 'var(--pfd-background)',
    color: 'var(--pfd-foreground)',
    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
  },
  '.pfd-ui-tabs__trigger:disabled': { opacity: 0.5, pointerEvents: 'none' },
  '.pfd-ui-tabs__panel': { outline: 'none' },
  '.pfd-ui-tabs__panel:focus-visible': { outline: '2px solid var(--pfd-ring)', outlineOffset: '2px' },
  '.pfd-ui-tabs__panel[hidden]': { display: 'none' },
});
