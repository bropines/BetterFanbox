import { el } from '../utils/dom';
import { icon, type IconName } from './icons';
import { kitIcon } from './kit';
import { animate, EASE_OUT, motionEnabled, pressFeedback, SPRING } from './motion';

/**
 * Small animated controls built on the kit look (classes `pfd-w-*`, styles in ./styles.ts).
 */

export type ActionState = 'idle' | 'loading' | 'success' | 'error';

/** Button that morphs idle → spinner → check (designbookmark "Loading to success"). */
export function actionButton(options: {
  label: string;
  icon: IconName;
  variant?: 'primary' | 'secondary' | 'outline';
  onClick: () => void | Promise<unknown>;
  ariaLabel?: string;
}): HTMLButtonElement & { setState(state: ActionState, label?: string): void } {
  const glyph = el('span', { className: 'pfd-w-act__glyph' }, [kitIcon(options.icon)]);
  const text = el('span', { className: 'pfd-w-act__label' }, [options.label]);
  const button = el('button', {
    type: 'button',
    className: `pfd-w-act pfd-w-act--${options.variant ?? 'primary'}`,
  }, [glyph, text]) as HTMLButtonElement & { setState(state: ActionState, label?: string): void };
  if (options.ariaLabel) button.setAttribute('aria-label', options.ariaLabel);
  let state: ActionState = 'idle';
  button.setState = (next, label) => {
    if (next === state && !label) return;
    state = next;
    button.dataset.state = next;
    const name: IconName = next === 'loading' ? 'loader-circle' : next === 'success' ? 'check' : next === 'error' ? 'circle-x' : options.icon;
    glyph.replaceChildren(kitIcon(name, next === 'loading' ? 'pfd-ui-spin' : undefined));
    text.textContent = label ?? options.label;
    button.disabled = next === 'loading';
    void animate(glyph, [{ transform: 'scale(0.4) rotate(-30deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: SPRING });
  };
  button.addEventListener('click', async () => {
    if (state === 'loading') return;
    pressFeedback(button);
    await options.onClick();
  });
  return button;
}

/**
 * Hold-to-confirm (designbookmark "Hold to publish"): the fill grows while the button is held and
 * the action runs when it is full. Releasing early rolls it back. Enter/Space work the same way.
 */
export function holdButton(options: { label: string; holdLabel: string; icon: IconName; duration?: number; onConfirm: () => void }): HTMLButtonElement {
  const duration = options.duration ?? 1200;
  const fill = el('span', { className: 'pfd-w-hold__fill' });
  const text = el('span', { className: 'pfd-w-act__label' }, [options.label]);
  const button = el('button', { type: 'button', className: 'pfd-w-act pfd-w-act--danger pfd-w-hold' }, [
    fill,
    el('span', { className: 'pfd-w-act__glyph' }, [kitIcon(options.icon)]),
    text,
  ]);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let anim: Animation | null = null;

  const start = () => {
    if (timer) return;
    text.textContent = options.holdLabel;
    if (motionEnabled() && typeof fill.animate === 'function') {
      anim = fill.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration, easing: 'linear', fill: 'forwards' });
    } else {
      fill.style.transform = 'scaleX(0.5)';
    }
    timer = setTimeout(() => {
      timer = null;
      text.textContent = options.label;
      anim?.cancel();
      fill.style.transform = '';
      options.onConfirm();
    }, duration);
  };
  const cancel = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    text.textContent = options.label;
    if (anim) anim.reverse();
    else fill.style.transform = '';
  };
  button.addEventListener('pointerdown', (e) => {
    if (e.button === 0) start();
  });
  ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach((ev) => button.addEventListener(ev, cancel));
  button.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
      e.preventDefault();
      start();
    }
  });
  button.addEventListener('keyup', (e) => {
    if (e.key === 'Enter' || e.key === ' ') cancel();
  });
  return button;
}

/** Steps with a connector that fills as the task moves on (designbookmark "Step progress"). */
export function stepProgress(labels: string[]): HTMLElement & { setStep(index: number, done?: boolean): void } {
  const steps = labels.map((label, i) =>
    el('li', { className: 'pfd-w-steps__step' }, [
      el('span', { className: 'pfd-w-steps__dot' }, [el('span', { className: 'pfd-w-steps__num' }, [String(i + 1)])]),
      el('span', { className: 'pfd-w-steps__label' }, [label]),
    ]),
  );
  const bar = el('span', { className: 'pfd-w-steps__bar' });
  const root = el('ol', { className: 'pfd-w-steps' }, [el('span', { className: 'pfd-w-steps__track' }, [bar]), ...steps]) as unknown as HTMLElement & {
    setStep(index: number, done?: boolean): void;
  };
  let current = -1;
  root.setStep = (index, done = false) => {
    const key = index + (done ? 0.5 : 0);
    if (key === current) return;
    current = key;
    steps.forEach((step, i) => {
      const complete = i < index || (done && i === index);
      step.dataset.state = complete ? 'done' : i === index ? 'active' : 'todo';
      const dot = step.querySelector('.pfd-w-steps__dot')!;
      dot.replaceChildren(complete ? icon('check', 'pfd-ui-icon') : el('span', { className: 'pfd-w-steps__num' }, [String(i + 1)]));
      if (i === index && !done) void animate(dot, [{ transform: 'scale(0.7)' }, { transform: 'scale(1)' }], { duration: 300, easing: SPRING });
    });
    const ratio = labels.length > 1 ? Math.min(1, (index + (done ? 1 : 0)) / (labels.length - 1)) : 1;
    bar.style.transform = `scaleX(${ratio})`;
  };
  return root;
}

/** Ring progress for the dock button. */
export function ring(): SVGSVGElement & { setValue(ratio: number | null): void } {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg') as SVGSVGElement & { setValue(ratio: number | null): void };
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('class', 'pfd-w-ring');
  const track = document.createElementNS(ns, 'circle');
  const bar = document.createElementNS(ns, 'circle');
  for (const c of [track, bar]) {
    c.setAttribute('cx', '24');
    c.setAttribute('cy', '24');
    c.setAttribute('r', '22');
    c.setAttribute('fill', 'none');
    c.setAttribute('stroke-width', '3');
  }
  track.setAttribute('class', 'pfd-w-ring__track');
  bar.setAttribute('class', 'pfd-w-ring__bar');
  const length = 2 * Math.PI * 22;
  bar.style.strokeDasharray = String(length);
  bar.style.strokeDashoffset = String(length);
  svg.append(track, bar);
  svg.setValue = (ratio) => {
    svg.dataset.active = ratio === null ? 'false' : 'true';
    bar.style.strokeDashoffset = String(length * (1 - Math.max(0, Math.min(1, ratio ?? 0))));
  };
  return svg;
}

/** Stat with a rolling number. */
export function stat(label: string): HTMLElement & { set(value: string, tone?: 'default' | 'success' | 'warning' | 'danger'): void } {
  const value = el('span', { className: 'pfd-w-stat__value' }, ['0']);
  const root = el('div', { className: 'pfd-w-stat' }, [
    el('span', { className: 'pfd-w-stat__clip' }, [value]),
    el('span', { className: 'pfd-w-stat__label' }, [label]),
  ]) as unknown as HTMLElement & { set(value: string, tone?: 'default' | 'success' | 'warning' | 'danger'): void };
  root.set = (text, tone = 'default') => {
    root.dataset.tone = tone;
    if (value.textContent === text) return;
    value.textContent = text;
    void animate(value, [{ transform: 'translateY(40%)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: EASE_OUT });
  };
  return root;
}
