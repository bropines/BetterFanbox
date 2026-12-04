import { describe, expect, it } from 'vitest';
import { activeTokenField, joinTemplate, parseTemplate, tokenField } from '../src/ui/tokenField';

const labels = { separator: 'folder', remove: 'Remove', addText: 'text', asText: 'As text', asBlocks: 'As blocks' };

function make(value: string) {
  const changes: string[] = [];
  const field = tokenField({ value, ariaLabel: 'Template', labels, onChange: (v) => changes.push(v) });
  document.body.append(field.element);
  const items = () => [...field.element.querySelectorAll<HTMLElement>('.pfd-tf__item')].map((n) => n.querySelector('.pfd-tf__text')!.textContent);
  const caret = field.element.querySelector<HTMLInputElement>('.pfd-tf__caret')!;
  const key = (target: HTMLElement, k: string, extra: KeyboardEventInit = {}) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }));
  return { field, changes, items, caret, key, last: () => changes.at(-1) };
}

describe('template parsing', () => {
  it('splits tokens, dividers and text and joins back unchanged', () => {
    const value = 'fanbox/{user}/{date}-{title}/{index}';
    expect(parseTemplate(value)).toEqual([
      { kind: 'text', text: 'fanbox' },
      { kind: 'sep' },
      { kind: 'token', text: '{user}' },
      { kind: 'sep' },
      { kind: 'token', text: '{date}' },
      { kind: 'text', text: '-' },
      { kind: 'token', text: '{title}' },
      { kind: 'sep' },
      { kind: 'token', text: '{index}' },
    ]);
    for (const v of [value, 'a{b', '{a}{b}', '//x', '{no/token}', '']) expect(joinTemplate(parseTemplate(v))).toBe(v);
  });
});

describe('token field', () => {
  it('shows one block per piece and keeps the caret at the end', () => {
    const { items, field } = make('fanbox/{user}');
    expect(items()).toEqual(['fanbox', '/', '{user}']);
    expect(field.element.querySelector('.pfd-tf__row')!.lastElementChild!.className).toBe('pfd-tf__caret');
  });

  it('inserts at the caret and merges neighbouring text', () => {
    const { field, items, last } = make('a/{user}');
    field.insert('-');
    field.insert('{title}');
    expect(last()).toBe('a/{user}-{title}');
    field.insert('x');
    field.insert('y');
    expect(items()).toEqual(['a', '/', '{user}', '-', '{title}', 'xy']);
  });

  it('turns typed "/" and "{token}" into blocks', () => {
    const { caret, items, last } = make('a');
    caret.value = 'b/';
    caret.dispatchEvent(new Event('input'));
    caret.value = '{date}';
    caret.dispatchEvent(new Event('input'));
    expect(items()).toEqual(['ab', '/', '{date}']);
    expect(last()).toBe('ab/{date}');
  });

  it('Backspace in the empty caret removes the block before it', () => {
    const { caret, key, last } = make('a/{user}');
    key(caret, 'Backspace');
    expect(last()).toBe('a/');
  });

  it('Alt+arrows move a block, Delete removes it', () => {
    const { field, key, last } = make('{a}-{b}');
    const first = field.element.querySelector<HTMLElement>('[data-index="0"]')!;
    key(first, 'ArrowRight', { altKey: true });
    expect(last()).toBe('-{a}{b}');
    key(field.element.querySelector<HTMLElement>('[data-index="2"]')!, 'Delete');
    expect(last()).toBe('-{a}');
  });

  it('the × button removes its block', () => {
    const { field, last } = make('x/{user}');
    field.element.querySelector<HTMLElement>('[data-index="1"] .pfd-tf__remove')!.click();
    expect(last()).toBe('x{user}');
  });

  it('switches to plain text and back', () => {
    const { field, items, last } = make('a/{b}');
    const toggle = field.element.querySelector<HTMLButtonElement>('.pfd-tf__toggle')!;
    const raw = field.element.querySelector<HTMLInputElement>('.pfd-tf__raw')!;
    toggle.click();
    expect(raw.value).toBe('a/{b}');
    raw.value = '{c}/d';
    raw.dispatchEvent(new Event('input'));
    expect(last()).toBe('{c}/d');
    toggle.click();
    expect(items()).toEqual(['{c}', '/', 'd']);
  });

  it('remembers the field used last', () => {
    const one = make('a').field;
    const two = make('b').field;
    two.element.querySelector<HTMLInputElement>('.pfd-tf__caret')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(activeTokenField()).toBe(two);
    two.element.remove();
    expect(activeTokenField()).not.toBe(two);
    expect(one.element.isConnected).toBe(true);
  });
});
