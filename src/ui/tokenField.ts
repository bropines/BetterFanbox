// A template field built from blocks: tokens ({user}), folder dividers (/) and pieces of plain text.
// Blocks are dragged to reorder (pointer events, so mouse, pen and touch), removed with × or Backspace,
// moved with Alt+arrows; text pieces are edited by double-click. The caret is a small input among the
// blocks: typing there adds text ("/" makes a divider, "{token}" a token), Backspace removes the block
// before it, arrows move it. The value stays a plain string; a toggle shows it as one text field.
//
// Generic on purpose (no i18n, no settings): the labels come in through the options, so it can move to
// the UI kit later.
import { el } from '../utils/dom';
import { portal } from './kit';
import { kitIcon } from './kit/utils';

export type TemplatePiece = { kind: 'token'; text: string } | { kind: 'sep' } | { kind: 'text'; text: string };

const TOKEN = /^\{[^{}/]+\}$/;

/** "a/{b}-c" → text a, divider, token {b}, text -c. */
export function parseTemplate(value: string): TemplatePiece[] {
  return value
    .split(/(\{[^{}/]+\}|\/)/)
    .filter((part) => part !== '')
    .map((part): TemplatePiece => (part === '/' ? { kind: 'sep' } : TOKEN.test(part) ? { kind: 'token', text: part } : { kind: 'text', text: part }));
}

export function joinTemplate(pieces: TemplatePiece[]): string {
  return pieces.map((p) => (p.kind === 'sep' ? '/' : p.text)).join('');
}

/** Neighbouring text pieces become one, empty ones go. */
function normalize(pieces: TemplatePiece[]): TemplatePiece[] {
  const out: TemplatePiece[] = [];
  for (const p of pieces) {
    if (p.kind === 'text' && !p.text) continue;
    const last = out.at(-1);
    if (p.kind === 'text' && last?.kind === 'text') out[out.length - 1] = { kind: 'text', text: last.text + p.text };
    else out.push(p);
  }
  return out;
}

export interface TokenFieldLabels {
  /** The divider block, for screen readers ("folder"). */
  separator: string;
  remove: string;
  /** Placeholder of the caret input. */
  addText: string;
  /** Toggle to the plain text field, and back. */
  asText: string;
  asBlocks: string;
}

export interface TokenFieldOptions {
  value: string;
  ariaLabel: string;
  labels: TokenFieldLabels;
  /** Tooltip of a token block. */
  describe?: (token: string) => string;
  onChange: (value: string) => void;
}

export interface TokenFieldHandle {
  element: HTMLElement;
  /** Inserts a template fragment ("{user}", "/", text) at the caret. */
  insert: (fragment: string) => void;
  focus: () => void;
}

const fields = new Set<TokenFieldHandle>();
let lastActive: TokenFieldHandle | null = null;

/** The field used last that is still on the page, else the first one on the page. */
export function activeTokenField(): TokenFieldHandle | null {
  for (const f of fields) if (!f.element.isConnected) fields.delete(f);
  if (lastActive?.element.isConnected) return lastActive;
  return fields.values().next().value ?? null;
}

const DRAG_START = 4;

export function tokenField(options: TokenFieldOptions): TokenFieldHandle {
  let pieces = parseTemplate(options.value);
  /** The caret's place: before pieces[caret]. */
  let caret = pieces.length;
  let raw = false;

  const row = el('div', { className: 'pfd-tf__row', role: 'list' });
  row.setAttribute('aria-label', options.ariaLabel);
  const caretInput = el('input', { type: 'text', className: 'pfd-tf__caret', spellcheck: false, placeholder: options.labels.addText }) as HTMLInputElement;
  caretInput.setAttribute('aria-label', options.labels.addText);
  const rawInput = el('input', { type: 'text', className: 'pfd-ui-input pfd-tf__raw', spellcheck: false }) as HTMLInputElement;
  rawInput.setAttribute('aria-label', options.ariaLabel);
  const toggle = el('button', { type: 'button', className: 'pfd-ui-button pfd-ui-button--ghost pfd-ui-button--icon pfd-tf__toggle' });
  const element = el('div', { className: 'pfd-tf' }, [row, rawInput, toggle]);

  const commit = () => {
    pieces = normalize(pieces);
    caret = Math.min(caret, pieces.length);
    options.onChange(joinTemplate(pieces));
  };

  function block(p: TemplatePiece, index: number, filePart: boolean): HTMLElement {
    const label = p.kind === 'sep' ? '/' : p.text;
    const node = el('span', { className: `pfd-tf__item pfd-tf__item--${p.kind}`, role: 'listitem', tabIndex: -1 }, [
      el('span', { className: 'pfd-tf__text' }, [label]),
    ]);
    node.dataset.index = String(index);
    if (filePart) node.dataset.part = 'file';
    if (p.kind === 'sep') node.setAttribute('aria-label', options.labels.separator);
    if (p.kind === 'token' && options.describe) node.title = options.describe(p.text);
    const x = el('button', { type: 'button', className: 'pfd-tf__remove', tabIndex: -1, title: options.labels.remove }, [kitIcon('x')]);
    x.setAttribute('aria-label', `${options.labels.remove} ${label}`);
    x.addEventListener('click', (e) => {
      e.stopPropagation();
      removeAt(index);
    });
    node.append(x);
    node.addEventListener('dblclick', () => p.kind === 'text' && editText(index));
    node.addEventListener('keydown', (e) => itemKey(e, index));
    node.addEventListener('pointerdown', (e) => startDrag(e, index, node));
    return node;
  }

  function render(focusIndex?: number | 'caret'): void {
    const lastSep = pieces.map((p) => p.kind).lastIndexOf('sep');
    const nodes = pieces.map((p, i) => block(p, i, i > lastSep));
    nodes.splice(caret, 0, caretInput as unknown as HTMLElement);
    row.replaceChildren(...nodes);
    // Roving tab stop: Tab reaches the caret, arrows walk the blocks
    if (focusIndex === 'caret') caretInput.focus();
    else if (focusIndex !== undefined) (row.querySelector(`[data-index="${focusIndex}"]`) as HTMLElement | null)?.focus();
  }

  function insert(fragment: string): void {
    if (raw) {
      const at = rawInput.selectionStart ?? rawInput.value.length;
      rawInput.value = rawInput.value.slice(0, at) + fragment + rawInput.value.slice(rawInput.selectionEnd ?? at);
      rawInput.setSelectionRange(at + fragment.length, at + fragment.length);
      pieces = parseTemplate(rawInput.value);
      commit();
      rawInput.focus();
      return;
    }
    const added = parseTemplate(fragment);
    pieces.splice(caret, 0, ...added);
    caret += added.length;
    const before = pieces.length;
    pieces = normalize(pieces);
    caret -= before - pieces.length;
    caret = Math.max(0, Math.min(caret, pieces.length));
    commit();
    render('caret');
  }

  function removeAt(index: number): void {
    pieces.splice(index, 1);
    if (caret > index) caret--;
    commit();
    render(pieces.length ? Math.min(index, pieces.length - 1) : 'caret');
  }

  function move(index: number, to: number): void {
    if (to < 0 || to >= pieces.length || to === index) return;
    const [p] = pieces.splice(index, 1);
    pieces.splice(to, 0, p!);
    commit();
    render(Math.min(to, pieces.length - 1));
  }

  function editText(index: number): void {
    const p = pieces[index];
    if (p?.kind !== 'text') return;
    const node = row.querySelector(`[data-index="${index}"]`);
    const edit = el('input', { type: 'text', className: 'pfd-tf__edit', spellcheck: false, value: p.text }) as HTMLInputElement;
    edit.size = Math.max(2, p.text.length);
    let done = false;
    const finish = (save: boolean) => {
      if (done) return;
      done = true;
      if (save) {
        // The edit may add dividers or tokens too
        const added = parseTemplate(edit.value);
        pieces.splice(index, 1, ...added);
        if (caret > index) caret += added.length - 1;
        commit();
      }
      render(Math.min(index, pieces.length - 1));
    };
    edit.addEventListener('input', () => (edit.size = Math.max(2, edit.value.length)));
    edit.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
    edit.addEventListener('blur', () => finish(true));
    node?.replaceWith(edit);
    edit.focus();
    edit.select();
  }

  function itemKey(e: KeyboardEvent, index: number): void {
    const focusAt = (i: number) => {
      if (i >= pieces.length) {
        caret = pieces.length;
        render('caret');
      } else (row.querySelector(`[data-index="${Math.max(0, i)}"]`) as HTMLElement | null)?.focus();
    };
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowRight': {
        const d = e.key === 'ArrowLeft' ? -1 : 1;
        if (e.altKey) move(index, index + d);
        else focusAt(index + d);
        break;
      }
      case 'Home':
        focusAt(0);
        break;
      case 'End':
        focusAt(pieces.length);
        break;
      case 'Delete':
      case 'Backspace':
        removeAt(index);
        break;
      case 'Enter':
      case 'F2':
        if (pieces[index]?.kind === 'text') editText(index);
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  caretInput.addEventListener('keydown', (e) => {
    const empty = caretInput.value === '';
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!empty) flushCaret();
      return;
    }
    if (!empty) return;
    if (e.key === 'Backspace' && caret > 0) {
      e.preventDefault();
      pieces.splice(caret - 1, 1);
      caret--;
      commit();
      render('caret');
    } else if (e.key === 'ArrowLeft' && caret > 0) {
      e.preventDefault();
      if (e.altKey) {
        caret--;
        render('caret');
      } else (row.querySelector(`[data-index="${caret - 1}"]`) as HTMLElement | null)?.focus();
    } else if (e.key === 'ArrowRight' && caret < pieces.length) {
      e.preventDefault();
      if (e.altKey) {
        caret++;
        render('caret');
      } else (row.querySelector(`[data-index="${caret}"]`) as HTMLElement | null)?.focus();
    }
  });
  // "/" and a closed "{token}" turn into blocks as they are typed; other text waits for Enter or blur
  caretInput.addEventListener('input', () => {
    if (/[/}]/.test(caretInput.value)) flushCaret();
    caretInput.size = Math.max(4, caretInput.value.length + 1);
  });
  caretInput.addEventListener('blur', () => caretInput.value && flushCaret(false));

  function flushCaret(focus = true): void {
    const text = caretInput.value;
    caretInput.value = '';
    caretInput.size = 4;
    if (!text) return;
    const added = parseTemplate(text);
    pieces.splice(caret, 0, ...added);
    caret += added.length;
    const before = pieces.length;
    pieces = normalize(pieces);
    caret = Math.max(0, Math.min(caret - (before - pieces.length), pieces.length));
    commit();
    render(focus ? 'caret' : undefined);
  }

  // Clicking empty space in the row puts the caret at the end
  row.addEventListener('pointerdown', (e) => {
    if (e.target !== row) return;
    e.preventDefault();
    caret = pieces.length;
    render('caret');
  });

  function startDrag(down: PointerEvent, index: number, node: HTMLElement): void {
    if (down.button !== 0 || (down.target as Element).closest('.pfd-tf__remove')) return;
    const x0 = down.clientX;
    const y0 = down.clientY;
    let ghost: HTMLElement | null = null;
    let target = index;
    const marker = el('span', { className: 'pfd-tf__marker' });

    const drop = (e: PointerEvent): number => {
      // The gap nearest to the pointer, in reading order (the row wraps)
      const items = [...row.querySelectorAll<HTMLElement>('.pfd-tf__item')];
      let best = items.length;
      let bestDist = Infinity;
      items.forEach((item, i) => {
        const r = item.getBoundingClientRect();
        const dy = e.clientY < r.top ? r.top - e.clientY : e.clientY > r.bottom ? e.clientY - r.bottom : 0;
        for (const [edge, gap] of [[r.left, i], [r.right, i + 1]] as const) {
          const dist = dy * 4 + Math.abs(e.clientX - edge);
          if (dist < bestDist) {
            bestDist = dist;
            best = gap;
          }
        }
      });
      return best;
    };

    const moveFn = (e: PointerEvent) => {
      if (!ghost) {
        if (Math.hypot(e.clientX - x0, e.clientY - y0) < DRAG_START) return;
        const r = node.getBoundingClientRect();
        ghost = portal(node.cloneNode(true) as HTMLElement);
        ghost.classList.add('pfd-tf__ghost');
        ghost.style.width = `${r.width}px`;
        ghost.dataset.dx = String(x0 - r.left);
        ghost.dataset.dy = String(y0 - r.top);
        node.classList.add('pfd-tf__item--dragging');
        element.classList.add('pfd-tf--dragging');
      }
      ghost.style.left = `${e.clientX - Number(ghost.dataset.dx)}px`;
      ghost.style.top = `${e.clientY - Number(ghost.dataset.dy)}px`;
      target = drop(e);
      const items = row.querySelectorAll<HTMLElement>('.pfd-tf__item');
      const ref = items[target];
      if (ref) row.insertBefore(marker, ref);
      else row.append(marker);
    };
    const up = () => {
      node.removeEventListener('pointermove', moveFn);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', cancel);
      element.classList.remove('pfd-tf--dragging');
      if (!ghost) return;
      ghost.remove();
      marker.remove();
      const to = target > index ? target - 1 : target;
      if (to !== index) {
        const [p] = pieces.splice(index, 1);
        pieces.splice(to, 0, p!);
        commit();
      }
      render(Math.min(to, pieces.length - 1));
    };
    const cancel = () => {
      target = index;
      up();
    };
    node.setPointerCapture(down.pointerId);
    node.addEventListener('pointermove', moveFn);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', cancel);
  }

  function setRaw(next: boolean): void {
    raw = next;
    element.classList.toggle('pfd-tf--raw', raw);
    toggle.replaceChildren(kitIcon(raw ? 'layout-grid' : 'code'));
    const label = raw ? options.labels.asBlocks : options.labels.asText;
    toggle.title = label;
    toggle.setAttribute('aria-label', label);
    toggle.setAttribute('aria-pressed', String(raw));
    if (raw) rawInput.value = joinTemplate(pieces);
    else {
      pieces = normalize(parseTemplate(rawInput.value));
      caret = pieces.length;
      render();
    }
  }
  toggle.addEventListener('click', () => {
    setRaw(!raw);
    if (raw) rawInput.focus();
    else caretInput.focus();
  });
  rawInput.addEventListener('input', () => {
    pieces = parseTemplate(rawInput.value);
    options.onChange(rawInput.value);
  });

  const handle: TokenFieldHandle = { element, insert, focus: () => (raw ? rawInput : caretInput).focus() };
  element.addEventListener('focusin', () => (lastActive = handle));
  fields.add(handle);
  caretInput.size = 4;
  rawInput.value = joinTemplate(pieces);
  setRaw(false);
  return handle;
}
