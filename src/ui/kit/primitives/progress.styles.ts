import { css } from '../../../utils/cssBuilder';

export const progressStyles = css({
  '.pfd-ui-progress': {
    position: 'relative',
    width: '100%',
    height: '8px',
    overflow: 'hidden',
    borderRadius: '9999px',
    background: 'color-mix(in srgb, var(--pfd-primary) 20%, transparent)',
  },
  '.pfd-ui-progress__indicator': {
    width: '100%',
    height: '100%',
    background: 'var(--pfd-primary)',
    transition: 'transform 0.3s ease',
  },
  '.pfd-ui-progress[data-state="indeterminate"] .pfd-ui-progress__indicator': {
    width: '40%',
    animation: 'pfd-ui-progress-slide 1.2s ease-in-out infinite',
  },
  '@keyframes pfd-ui-progress-slide': {
    from: { transform: 'translateX(-100%)' },
    to: { transform: 'translateX(250%)' },
  },
});
