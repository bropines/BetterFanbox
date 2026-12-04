// A colour picker in the panel's own theme (the browser's one is a white system window): a
// saturation/brightness square, a hue strip, a hex field, the eyedropper where the browser has one,
// and ready colours. Changes are live while picking; `onChange` runs once when the picker closes.
import { t } from '../i18n';
import { el } from '../utils/dom';
import { popover } from './kit';
import { kitIcon } from './kit/utils';

export interface ColorPickerOptions {
  value: string;
  ariaLabel: string;
  /** Ready colours shown under the strips. */
  swatches?: string[];
  /** Every change while picking. */
  onInput?: (hex: string) => void;
  /** Once, when the picker closes with a different colour than it opened with. */
  onChange?: (hex: string) => void;
}

interface Hsv {
  h: number;
  s: number;
  v: number;
}

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));

/** "#abc" or "#aabbcc" (any case) → "#aabbcc"; anything else → null. */
export function normalizeHex(text: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return null;
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return `#${h.toLowerCase()}`;
}

export function hexToHsv(hex: string): Hsv {
  const n = normalizeHex(hex) ?? '#000000';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(n.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: ((h * 60) + 360) % 360, s: max ? d / max : 0, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * clamp(Math.min(k, 4 - k))) * 255);
  };
  return `#${[f(5), f(3), f(1)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/** Calls `fn` with the pointer position inside `area` (0..1) on press and while dragging. */
function dragArea(area: HTMLElement, fn: (x: number, y: number) => void, done: () => void): void {
  area.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    area.setPointerCapture(event.pointerId);
    const at = (e: PointerEvent) => {
      const r = area.getBoundingClientRect();
      fn(clamp((e.clientX - r.left) / (r.width || 1)), clamp((e.clientY - r.top) / (r.height || 1)));
    };
    at(event);
    (area.querySelector('[role=slider]') as HTMLElement | null)?.focus({ preventScroll: true });
    const up = () => {
      area.removeEventListener('pointermove', at);
      area.removeEventListener('pointerup', up);
      area.removeEventListener('pointercancel', up);
      done();
    };
    area.addEventListener('pointermove', at);
    area.addEventListener('pointerup', up);
    area.addEventListener('pointercancel', up);
  });
}

/** A button showing the colour; it opens the picker. */
export function colorPicker(options: ColorPickerOptions): HTMLElement {
  let hex = normalizeHex(options.value) ?? '#000000';
  let hsv = hexToHsv(hex);
  let opened = hex;

  const chip = el('span', { className: 'pfd-cp-chip' });
  const code = el('span', { className: 'pfd-cp-code' });
  const trigger = el('button', { type: 'button', className: 'pfd-cp-trigger' }, [chip, code]);
  trigger.setAttribute('aria-label', options.ariaLabel);

  const svThumb = el('span', { className: 'pfd-cp-thumb', role: 'slider', tabIndex: 0 });
  svThumb.setAttribute('aria-label', t('color.shade'));
  const sv = el('div', { className: 'pfd-cp-sv' }, [svThumb]);
  const hueThumb = el('span', { className: 'pfd-cp-thumb', role: 'slider', tabIndex: 0 });
  hueThumb.setAttribute('aria-label', t('color.hue'));
  hueThumb.setAttribute('aria-valuemin', '0');
  hueThumb.setAttribute('aria-valuemax', '360');
  const hue = el('div', { className: 'pfd-cp-hue' }, [hueThumb]);
  const preview = el('span', { className: 'pfd-cp-preview' });
  const field = el('input', { className: 'pfd-ui-input pfd-cp-hex', type: 'text', spellcheck: false, maxLength: 7 }) as HTMLInputElement;
  field.setAttribute('aria-label', 'HEX');

  const Dropper = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
  const dropper = Dropper
    ? el('button', { type: 'button', className: 'pfd-ui-button pfd-ui-button--ghost pfd-ui-button--icon pfd-cp-dropper', title: t('color.pick') }, [kitIcon('pipette')])
    : null;
  dropper?.setAttribute('aria-label', t('color.pick'));

  const swatches = el('div', { className: 'pfd-cp-swatches' });
  for (const c of [...new Set((options.swatches ?? []).map((s) => normalizeHex(s)).filter((s): s is string => !!s))]) {
    const b = el('button', { type: 'button', className: 'pfd-cp-swatch', title: c });
    b.style.background = c;
    b.setAttribute('aria-label', c);
    b.addEventListener('click', () => setHex(c));
    swatches.append(b);
  }

  function paint(fromField = false): void {
    chip.style.background = preview.style.background = hex;
    code.textContent = hex;
    sv.style.setProperty('--pfd-cp-hue', `hsl(${hsv.h} 100% 50%)`);
    svThumb.style.left = `${hsv.s * 100}%`;
    svThumb.style.top = `${(1 - hsv.v) * 100}%`;
    svThumb.style.background = hex;
    svThumb.setAttribute('aria-valuetext', hex);
    hueThumb.style.left = `${(hsv.h / 360) * 100}%`;
    hueThumb.style.background = `hsl(${hsv.h} 100% 50%)`;
    hueThumb.setAttribute('aria-valuenow', String(Math.round(hsv.h)));
    if (!fromField) field.value = hex;
  }

  function commitHsv(next: Hsv): void {
    hsv = next;
    hex = hsvToHex(hsv);
    paint();
    options.onInput?.(hex);
  }

  function setHex(next: string, fromField = false): void {
    hex = next;
    hsv = hexToHsv(next);
    paint(fromField);
    options.onInput?.(hex);
  }

  dragArea(sv, (x, y) => commitHsv({ ...hsv, s: x, v: 1 - y }), () => {});
  dragArea(hue, (x) => commitHsv({ ...hsv, h: x * 360 }), () => {});
  svThumb.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!d) return;
    e.preventDefault();
    commitHsv({ ...hsv, s: clamp(hsv.s + d[0]!), v: clamp(hsv.v + d[1]!) });
  });
  hueThumb.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 15 : 3;
    const d = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step }[e.key];
    if (d === undefined) return;
    e.preventDefault();
    commitHsv({ ...hsv, h: (hsv.h + d + 360) % 360 });
  });
  field.addEventListener('input', () => {
    const n = normalizeHex(field.value);
    if (n) setHex(n, true);
  });
  field.addEventListener('blur', () => (field.value = hex));
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      pop.close();
    }
  });
  dropper?.addEventListener('click', () => {
    new Dropper!()
      .open()
      .then((r) => {
        const n = normalizeHex(r.sRGBHex);
        if (n) setHex(n);
      })
      .catch(() => {});
  });

  const pop = popover({
    trigger,
    ariaLabel: options.ariaLabel,
    className: 'pfd-cp',
    side: 'bottom',
    align: 'start',
    content: () => [sv, hue, el('div', { className: 'pfd-cp-row' }, [preview, field, dropper]), swatches.childElementCount ? swatches : null],
    onOpenChange: (open) => {
      if (open) {
        opened = hex;
        return;
      }
      if (hex !== opened) options.onChange?.(hex);
    },
  });

  paint();
  return trigger;
}
