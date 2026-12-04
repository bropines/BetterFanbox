import { css } from '../../../utils/cssBuilder';

/** Look shared by input, textarea and select. */
export const controlBase = {
  display: 'flex',
  width: '100%',
  height: '36px',
  padding: '4px 12px',
  border: '1px solid var(--pfd-input)',
  borderRadius: 'calc(var(--pfd-radius) - 2px)',
  background: 'transparent',
  color: 'var(--pfd-foreground)',
  fontSize: '14px',
  lineHeight: '20px',
  boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
  outline: 'none',
  transition: 'border-color 0.15s, box-shadow 0.15s',
};

export const controlStates = (sel: string) => ({
  [`${sel}::placeholder`]: { color: 'var(--pfd-muted-foreground)', opacity: 1 },
  [`${sel}:focus-visible`]: {
    outline: 'none',
    borderColor: 'var(--pfd-ring)',
    boxShadow: '0 0 0 1px var(--pfd-ring)',
  },
  [`${sel}:disabled`]: { cursor: 'not-allowed', opacity: 0.5 },
  [`${sel}[aria-invalid="true"]`]: { borderColor: 'var(--pfd-danger)' },
  [`${sel}[aria-invalid="true"]:focus-visible`]: { boxShadow: '0 0 0 1px var(--pfd-danger)' },
});

export const inputStyles = css({
  '.pfd-ui-input': controlBase,
  ...controlStates('.pfd-ui-input'),
  '.pfd-ui-input[type="file"]': { padding: '6px 12px', fontSize: '13px' },
  '.pfd-ui-input::file-selector-button': {
    border: 0,
    background: 'transparent',
    color: 'var(--pfd-foreground)',
    fontWeight: 500,
    marginRight: '8px',
  },
});
