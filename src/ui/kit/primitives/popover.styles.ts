import { css } from '../../../utils/cssBuilder';
import { LAYERS } from '../layers';

export const popoverStyles = css({
  '.pfd-ui-popover': {
    position: 'fixed',
    zIndex: LAYERS.popover,
    width: '288px',
    maxWidth: 'calc(100vw - 16px)',
    maxHeight: 'calc(calc(100 * var(--pfd-vh, 1vh)) - 16px)',
    overflowY: 'auto',
    padding: '16px',
    border: '1px solid var(--pfd-border)',
    borderRadius: 'calc(var(--pfd-radius) - 2px)',
    background: 'var(--pfd-popover)',
    color: 'var(--pfd-popover-foreground)',
    boxShadow: 'var(--pfd-shadow)',
    outline: 'none',
    animation: 'pfd-ui-pop-in 0.12s ease-out',
  },
});
