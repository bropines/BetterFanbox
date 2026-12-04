import { css } from '../../../utils/cssBuilder';
import { LAYERS } from '../layers';

export const tooltipStyles = css({
  '.pfd-ui-tooltip': {
    position: 'fixed',
    zIndex: LAYERS.tooltip,
    maxWidth: '280px',
    padding: '6px 12px',
    borderRadius: 'calc(var(--pfd-radius) - 2px)',
    background: 'var(--pfd-primary)',
    color: 'var(--pfd-primary-foreground)',
    fontSize: '12px',
    lineHeight: 1.4,
    pointerEvents: 'none',
    overflowWrap: 'break-word',
    animation: 'pfd-ui-fade-in 0.1s ease-out',
  },
});
