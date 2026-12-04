import { css } from '../../../utils/cssBuilder';
import { LAYERS } from '../layers';

const slide = (name: string, from: string) => ({
  [`@keyframes ${name}`]: { from: { transform: from }, to: { transform: 'none' } },
});

export const sheetStyles = css({
  '.pfd-ui-sheet': {
    position: 'fixed',
    zIndex: LAYERS.modal,
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    padding: '24px',
    background: 'var(--pfd-background)',
    color: 'var(--pfd-foreground)',
    boxShadow: 'var(--pfd-shadow)',
    outline: 'none',
    animationDuration: '0.25s',
    animationTimingFunction: 'cubic-bezier(0.32, 0.72, 0, 1)',
  },
  '.pfd-ui-sheet--left, .pfd-ui-sheet--right': { top: 0, bottom: 0, width: '75%', maxWidth: '384px' },
  '.pfd-ui-sheet--left': { left: 0, borderRight: '1px solid var(--pfd-border)', animationName: 'pfd-ui-sheet-left' },
  '.pfd-ui-sheet--right': {
    right: 0,
    borderLeft: '1px solid var(--pfd-border)',
    animationName: 'pfd-ui-sheet-right',
  },
  '.pfd-ui-sheet--top, .pfd-ui-sheet--bottom': { left: 0, right: 0, maxHeight: 'calc(85 * var(--pfd-vh, 1vh))' },
  '.pfd-ui-sheet--top': { top: 0, borderBottom: '1px solid var(--pfd-border)', animationName: 'pfd-ui-sheet-top' },
  '.pfd-ui-sheet--bottom': {
    bottom: 0,
    borderTop: '1px solid var(--pfd-border)',
    borderRadius: 'var(--pfd-radius) var(--pfd-radius) 0 0',
    animationName: 'pfd-ui-sheet-bottom',
  },
  ...slide('pfd-ui-sheet-left', 'translateX(-100%)'),
  ...slide('pfd-ui-sheet-right', 'translateX(100%)'),
  ...slide('pfd-ui-sheet-top', 'translateY(-100%)'),
  ...slide('pfd-ui-sheet-bottom', 'translateY(100%)'),
});
