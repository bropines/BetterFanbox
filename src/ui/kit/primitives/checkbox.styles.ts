import { css } from '../../../utils/cssBuilder';

export const checkboxStyles = css({
  '.pfd-ui-checkbox': {
    appearance: 'none',
    WebkitAppearance: 'none',
    flexShrink: 0,
    width: '16px',
    height: '16px',
    margin: 0,
    border: '1px solid var(--pfd-primary)',
    borderRadius: '4px',
    background: 'transparent',
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'center',
    backgroundSize: '12px',
    boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
    cursor: 'pointer',
    transition: 'background-color 0.15s',
  },
  '.pfd-ui-checkbox:checked, .pfd-ui-checkbox:indeterminate': {
    background: 'var(--pfd-primary)',
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'center',
    backgroundSize: '12px',
  },
  '.pfd-ui-checkbox:checked': { backgroundImage: 'var(--pfd-check)' },
  '.pfd-ui-checkbox:indeterminate': { backgroundImage: 'var(--pfd-dash)' },
  '.pfd-ui-checkbox:disabled': { cursor: 'not-allowed', opacity: 0.5 },
});
