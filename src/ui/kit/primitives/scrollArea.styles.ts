import { css } from '../../../utils/cssBuilder';

export const scrollAreaStyles = css({
  '.pfd-ui-scroll': {
    position: 'relative',
    overflow: 'hidden',
    scrollbarWidth: 'thin',
    scrollbarColor: 'var(--pfd-border) transparent',
    overscrollBehavior: 'contain',
  },
  '.pfd-ui-scroll--vertical': { overflowY: 'auto' },
  '.pfd-ui-scroll--horizontal': { overflowX: 'auto' },
  '.pfd-ui-scroll--both': { overflow: 'auto' },
  '.pfd-ui-scroll::-webkit-scrollbar': { width: '10px', height: '10px' },
  '.pfd-ui-scroll::-webkit-scrollbar-track': { background: 'transparent' },
  '.pfd-ui-scroll::-webkit-scrollbar-thumb': {
    background: 'var(--pfd-border)',
    borderRadius: '9999px',
    border: '3px solid transparent',
    backgroundClip: 'padding-box',
  },
  '.pfd-ui-scroll::-webkit-scrollbar-thumb:hover': { backgroundColor: 'var(--pfd-muted-foreground)' },
});
