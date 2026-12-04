/**
 * Motion helpers (Web Animations API, no library). Patterns adapted from designbookmark.com/motion
 * to plain DOM: spring-like pop for panels, loading → success for buttons, a stacking list for the
 * activity feed, hold-to-confirm for big actions, a filling step progress. Everything collapses to
 * an instant change with prefers-reduced-motion or the "Animations: off" setting.
 */

let forced: 'auto' | 'on' | 'off' = 'auto';

export function setMotionPreference(value: 'auto' | 'on' | 'off'): void {
  forced = value;
}

export function motionEnabled(): boolean {
  if (forced === 'off') return false;
  if (forced === 'on') return true;
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Overshooting ease, close to a spring with light damping. */
export const SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
export const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)';

export function animate(el: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions): Promise<void> {
  if (!motionEnabled() || typeof el.animate !== 'function') return Promise.resolve();
  const animation = el.animate(keyframes, options);
  // `finished` does not always settle (seen in background tabs on Fanbox); a timer backs it up so
  // code waiting to remove a node never hangs
  const duration = typeof options.duration === 'number' ? options.duration : 300;
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, duration + (Number(options.delay) || 0) + 80);
    animation.finished.then(done, done);
  });
}

/** Panel / popover entering from its anchor corner. */
export function popIn(el: HTMLElement, origin = 'bottom right'): Promise<void> {
  el.style.transformOrigin = origin;
  return animate(
    el,
    [
      { opacity: 0, transform: 'translateY(8px) scale(0.94)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 320, easing: SPRING },
  );
}

export function popOut(el: HTMLElement): Promise<void> {
  return animate(
    el,
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(6px) scale(0.96)' },
    ],
    { duration: 160, easing: EASE_IN, fill: 'forwards' },
  );
}

/** New row in a list: slides down from above while the others make room. */
export function enterRow(el: HTMLElement): void {
  void animate(
    el,
    [
      { opacity: 0, transform: 'translateY(-10px) scale(0.98)', filter: 'blur(2px)' },
      { opacity: 1, transform: 'none', filter: 'none' },
    ],
    { duration: 260, easing: EASE_OUT },
  );
}

/** Height change of a container, from what it was to what it is now (call after changing content). */
export function morphHeight(el: HTMLElement, from: number): void {
  const to = el.offsetHeight;
  if (Math.abs(to - from) < 2) return;
  void animate(el, [{ height: `${from}px` }, { height: `${to}px` }], { duration: 220, easing: EASE_OUT });
}

/** Number that rolls to its new value. */
export function rollNumber(el: HTMLElement, value: string): void {
  if (el.textContent === value) return;
  el.textContent = value;
  void animate(
    el,
    [
      { transform: 'translateY(35%)', opacity: 0.4 },
      { transform: 'none', opacity: 1 },
    ],
    { duration: 180, easing: EASE_OUT },
  );
}

/** Short press feedback for buttons. */
export function pressFeedback(el: HTMLElement): void {
  void animate(el, [{ transform: 'scale(1)' }, { transform: 'scale(0.96)' }, { transform: 'scale(1)' }], { duration: 180, easing: EASE_OUT });
}

/** Attention nudge (dock badge when a task finishes). */
export function bump(el: HTMLElement): void {
  void animate(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 360, easing: SPRING });
}
