# UI kit (`src/ui/kit`)

Ported from kemono-download-button (MIT, bropines). See the credits in the root README.

A small shadcn/ui look-alike in vanilla TypeScript: zinc dark theme by default, light optional.
Each primitive is a function that returns an `HTMLElement` (built with `el()`), with its CSS in a
sibling `*.styles.ts` written with `css()`. `kitStyles` joins all of it.

## Two places to render

**Overlays (dialog, sheet, popover, tooltip, toast)** live in one open shadow root on
`<div id="pfd-root">`, a child of `document.body`, so page re-renders never remove them and
site CSS never reaches them. They portal themselves; you only call `open()`.

```ts
import { dialog, button, toast } from '../kit';
const d = dialog({ title: 'Settings', content: () => [/* nodes */], footer: [button({ label: 'Save', onClick: save })] });
d.open();
toast({ title: 'Saved', variant: 'success' });
```

For a custom floating panel, use `portal(node)` (or `getKitRoot()`) and a z-index from `LAYERS`.
A screen with its own CSS adds it with `addKitStyles(id, css)` (idempotent, returns the root). If the
page removes `#pfd-root`, the next `getKitRoot()` puts it back with those styles and the theme.

**Inline widgets in the page** (buttons on post cards, panels inside `#main`) stay in the light DOM.
Call `ensureKit()` once at startup: it injects `<style id="pfd-kit-styles">` into `<head>` and creates
the root. Wrap the widget in `.pfd-scope`, which carries the tokens and the reset:

```ts
ensureKit();
container.append(kitScope([button({ label: 'Download', icon: 'download' })]));
```

A widget can also be its own scope (`className: 'pfd-scope ...'`). Kit classes outside any scope are not styled.

In the light DOM the kit sheet is a rewritten copy (`lightDomKitStyles`): every `.pfd-ui-*` rule also
requires `:is(.pfd-scope, .pfd-scope *)`, which makes it two classes strong. That beats the site's
`button {}` / `.post-card button {}` rules without `!important`. The sheet is first in `<head>`, so a
call-site override needs two classes too (`.post-card-download-controls .pfd-ui-btn--size-icon`).

`.pfd-tokens` carries only the variables (no reset), for markup the kit must not reset: Plyr's player
(`kuiPlyr.styles` maps `--plyr-*` to kit tokens) and the site's comment cards.

## Blocks that arrive late

A block injected into the page flow whose data comes later (API, fetch) must not push the page when it lands.
Put a placeholder of its final size in at once, built from `skeleton()` (a shimmering box; size it with a class
or `width`/`height`), then `swapIn(placeholder, block)` fills the place, or `collapseAway(placeholder)` folds it
when there is nothing to show. Both ease the height over 200 ms when it changes (never with reduced motion);
pass `{ animate: !isCloaked() }` so a page that is not shown yet changes at once. Reserve only what can exist (a
module that is off, a hidden block or a tab the site does not have reserves nothing).

## Theme

Tokens are `--pfd-*` CSS variables (`--pfd-background`, `--pfd-primary`, `--pfd-radius`, `--pfd-font`...).
Dark applies on `:host` and `.pfd-scope`. Light: `setKitTheme('light')` for the shadow root, or
`data-theme="light"` (or `.pfd-theme-light`) on a `.pfd-scope`. Style new code with `var(--pfd-*)`, not hex values.

## Conventions

- Class names are `pfd-ui-<block>`, `pfd-ui-<block>__<part>`, `pfd-ui-<block>--<modifier>`. The existing
  `pfd-*` classes belong to the legacy UI; do not reuse them for kit markup.
- Every primitive takes `className`, which is appended to its own classes.
- Stateful controls return the native element and come with a setter instead of a wrapper object:
  `setButtonLoading`, `setSwitch` / `isSwitchOn`, `setSliderValue`, `setProgress`, `setFieldError`, `setTooltip`.
- `button({ href, target, download })` renders an `<a>` with the button look; `icon` also takes a ready SVG.
- Overlays return a handle: `{ open, close, isOpen, element }` (+ `body`, `footer` for dialog/sheet,
  `toggle` for popover, `update`/`dismiss` for toast).
- `Content` can be a factory (`() => nodes`); tabs, dialogs and popovers call it lazily on first show.
- Escape and outside clicks go through `dismissable()`, which keeps a stack: only the topmost layer
  closes. Mark an element with `data-pfd-dismiss-ignore` to make clicks on it not count as "outside".
- New primitive: add `primitives/foo.ts` + `foo.styles.ts`, register the styles in `styles.ts`,
  export from `index.ts`, and show it in `demo.ts`.

## Do / don't

- Do give icon-only buttons an `ariaLabel` and pair controls with `field()` for label, description and error.
- Do use the Lucide `IconName`s from `config/icons.ts`. Add new icons there.
- Don't attach overlays inside `#main` or put inline widgets in the shadow root.
- Don't use `innerHTML` with site data. Pass text through options, which set `textContent`.
- Don't add global selectors (`button {}`) to kit styles. Everything is class-scoped or under `:host` / `.pfd-scope`.
- Don't add React/Preact or a CSS framework. Keep each primitive small.

`openKitDemo()` in `demo.ts` opens a dialog with every primitive, to check visuals while migrating screens.
