import { css } from '../../../utils/cssBuilder';
import { controlBase, controlStates } from './input.styles';

export const selectStyles = css({
  '.pfd-ui-select': {
    ...controlBase,
    appearance: 'none',
    WebkitAppearance: 'none',
    paddingRight: '32px',
    backgroundImage: 'var(--pfd-chevron)',
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 10px center',
    backgroundSize: '16px',
    cursor: 'pointer',
    textOverflow: 'ellipsis',
    // One line: a long choice ("-- Load a saved template --") wrapped onto three and spilled out of the box
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    minWidth: 0,
  },
  ...controlStates('.pfd-ui-select'),
  '.pfd-ui-select option': { background: 'var(--pfd-popover)', color: 'var(--pfd-popover-foreground)' },
  // Customizable select (Chrome 135+): the open list is styled like a popover menu; other engines keep theirs
  '@supports (appearance: base-select)': {
    '.pfd-ui-select, .pfd-ui-select::picker(select)': { appearance: 'base-select' },
    '.pfd-ui-select': { display: 'flex', alignItems: 'center' },
    // The shown value is the select's own content here: kept to one line, cut with an ellipsis
    '.pfd-ui-select selectedcontent, .pfd-ui-select > button': { display: 'block', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
    '.pfd-ui-select::picker-icon': { display: 'none' },
    '.pfd-ui-select::picker(select)': {
      marginBlock: '4px',
      padding: '4px',
      border: '1px solid var(--pfd-border)',
      borderRadius: 'var(--pfd-radius)',
      background: 'var(--pfd-popover)',
      color: 'var(--pfd-popover-foreground)',
      boxShadow: 'var(--pfd-shadow)',
      maxHeight: 'min(320px, calc(60 * var(--pfd-vh, 1vh)))',
      overflowY: 'auto',
      scrollbarWidth: 'thin',
    },
    '.pfd-ui-select option': {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      minHeight: '32px',
      padding: '6px 8px',
      borderRadius: 'calc(var(--pfd-radius) - 2px)',
      background: 'transparent',
      fontSize: '14px',
      cursor: 'pointer',
    },
    '.pfd-ui-select option:is(:hover, :focus-visible)': { background: 'var(--pfd-accent)', color: 'var(--pfd-accent-foreground)', outline: 'none' },
    '.pfd-ui-select option:checked': { fontWeight: 500 },
    '.pfd-ui-select option::checkmark': { order: 1, marginLeft: 'auto', color: 'var(--pfd-primary)' },
    '.pfd-ui-select option:disabled': { opacity: 0.5, cursor: 'default' },
  },
});
