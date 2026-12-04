import { css } from '../../../utils/cssBuilder';

export const separatorStyles = css({
  '.pfd-ui-separator': { flexShrink: 0, background: 'var(--pfd-border)' },
  '.pfd-ui-separator--horizontal': { width: '100%', height: '1px' },
  '.pfd-ui-separator--vertical': { width: '1px', alignSelf: 'stretch', minHeight: '16px' },
});
