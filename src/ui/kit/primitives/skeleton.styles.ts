import { css } from '../../../utils/cssBuilder';

export const skeletonStyles = css({
  '.pfd-ui-skeleton': {
    display: 'block',
    flex: '0 0 auto',
    borderRadius: 'var(--pfd-radius)',
    background: 'linear-gradient(90deg, var(--pfd-muted) 0%, color-mix(in srgb, var(--pfd-muted) 55%, var(--pfd-foreground) 8%) 50%, var(--pfd-muted) 100%) 0 0 / 200% 100%',
    animation: 'pfd-ui-skeleton-shimmer 1.4s ease-in-out infinite',
  },
  '.pfd-ui-skeleton--pill': { borderRadius: '9999px' },
  '@keyframes pfd-ui-skeleton-shimmer': {
    from: { backgroundPosition: '100% 0' },
    to: { backgroundPosition: '-100% 0' },
  },
  '@media (prefers-reduced-motion: reduce)': {
    '.pfd-ui-skeleton': { animation: 'none' },
  },
});
