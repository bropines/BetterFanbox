import { css } from '../../../utils/cssBuilder';

export const fieldStyles = css({
  '.pfd-ui-label': {
    display: 'inline-block',
    fontSize: '14px',
    fontWeight: 500,
    lineHeight: 1,
    color: 'var(--pfd-foreground)',
    cursor: 'default',
  },
  '.pfd-ui-label[for]': { cursor: 'pointer' },
  '.pfd-ui-label__required': { color: 'var(--pfd-danger)' },
  '.pfd-ui-field': { display: 'flex', flexDirection: 'column', gap: '8px' },
  '.pfd-ui-field--horizontal': { flexDirection: 'row', alignItems: 'flex-start', gap: '12px' },
  '.pfd-ui-field--horizontal > .pfd-ui-checkbox': { marginTop: '1px' },
  '.pfd-ui-field__text': { display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0, paddingTop: '1px' },
  '.pfd-ui-field__description': { fontSize: '13px', lineHeight: 1.4, color: 'var(--pfd-muted-foreground)' },
  '.pfd-ui-field__error': { fontSize: '13px', fontWeight: 500, lineHeight: 1.4, color: 'var(--pfd-danger)' },
  '.pfd-ui-field__error[hidden]': { display: 'none' },
});
