import { css } from '../../utils/cssBuilder';

/** Prefixes a selector for both the shadow root and light-DOM scopes. */
export const scoped = (sel: string) => `:host ${sel}, .pfd-scope ${sel}`;
const ALL = `${scoped('*')}, ${scoped('*::before')}, ${scoped('*::after')}`;

/** Scoped reset: shields kit markup in the page from site styles. */
export const baseStyles = css({
  ':host': { all: 'initial' },
  ':host, .pfd-scope': {
    fontFamily: 'var(--pfd-font)',
    fontSize: '14px',
    fontWeight: 400,
    lineHeight: 1.5,
    letterSpacing: 'normal',
    textAlign: 'left',
    textTransform: 'none',
    color: 'var(--pfd-foreground)',
    WebkitFontSmoothing: 'antialiased',
    MozOsxFontSmoothing: 'grayscale',
  },
  [ALL]: {
    boxSizing: 'border-box',
    borderWidth: 0,
    borderStyle: 'solid',
    borderColor: 'var(--pfd-border)',
  },
  // Thin, token-coloured scrollbars everywhere in the kit instead of the system ones
  [scoped('*')]: { scrollbarWidth: 'thin', scrollbarColor: 'var(--pfd-border) transparent' },
  [scoped('*::-webkit-scrollbar')]: { width: '10px', height: '10px' },
  [scoped('*::-webkit-scrollbar-track')]: { background: 'transparent' },
  [scoped('*::-webkit-scrollbar-button')]: { display: 'none' },
  [scoped('*::-webkit-scrollbar-thumb')]: {
    background: 'var(--pfd-border)',
    borderRadius: '9999px',
    border: '3px solid transparent',
    backgroundClip: 'padding-box',
  },
  [scoped('*::-webkit-scrollbar-thumb:hover')]: { backgroundColor: 'var(--pfd-muted-foreground)' },
  [scoped(':where(button, input, select, textarea)')]: {
    font: 'inherit',
    color: 'inherit',
    letterSpacing: 'inherit',
    textTransform: 'none',
    textShadow: 'none',
    boxShadow: 'none',
    margin: 0,
    padding: 0,
    background: 'transparent',
    minWidth: 0,
    minHeight: 0,
    maxWidth: 'none',
    float: 'none',
  },
  [scoped(':where(button)')]: { cursor: 'pointer', lineHeight: 'inherit' },
  [scoped(':where(h1, h2, h3, h4, h5, h6, p, ul, ol, figure)')]: { margin: 0, padding: 0, font: 'inherit' },
  [scoped(':where(a)')]: { color: 'inherit', textDecoration: 'inherit' },
  [scoped(':focus-visible')]: { outline: '2px solid var(--pfd-ring)', outlineOffset: '2px' },
  [scoped(':focus:not(:focus-visible)')]: { outline: 'none' },
  [scoped('svg.pfd-ui-icon')]: {
    display: 'inline-block',
    width: '16px',
    height: '16px',
    flexShrink: 0,
    fill: 'none',
    stroke: 'currentColor',
    pointerEvents: 'none',
  },
  [scoped('.pfd-ui-spin')]: { animation: 'pfd-ui-spin 1s linear infinite' },
  [scoped('.pfd-ui-sr-only')]: {
    position: 'absolute',
    width: '1px',
    height: '1px',
    padding: 0,
    margin: '-1px',
    overflow: 'hidden',
    clip: 'rect(0, 0, 0, 0)',
    whiteSpace: 'nowrap',
  },
  [scoped('.pfd-ui-muted')]: { color: 'var(--pfd-muted-foreground)' },
  [scoped('.pfd-ui-stack')]: { display: 'flex', flexDirection: 'column', gap: '16px' },
  [scoped('.pfd-ui-row')]: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' },
  '@keyframes pfd-ui-spin': { to: { transform: 'rotate(360deg)' } },
  '@keyframes pfd-ui-fade-in': { from: { opacity: 0 }, to: { opacity: 1 } },
  '@keyframes pfd-ui-pop-in': {
    from: { opacity: 0, transform: 'scale(0.96)' },
    to: { opacity: 1, transform: 'scale(1)' },
  },
  '@keyframes pfd-ui-slide-up': {
    from: { opacity: 0, transform: 'translateY(16px)' },
    to: { opacity: 1, transform: 'translateY(0)' },
  },
  '@media (prefers-reduced-motion: reduce)': {
    [ALL]: { animationDuration: '0.01ms !important', transitionDuration: '0.01ms !important' },
  },
});
