# AGENTS.md

Notes for anyone (human or agent) changing this code.

## Layout

```
src/
  entries/        content.ts (extension), userscript.ts, background.ts (MV3 service worker)
  app/            boot.ts (start-up), api.ts (the one API client), jobs.ts (task from settings), actions.ts (panel actions)
  platform/       Platform interface; ext/ (chrome.*), userscript/ (GM_*). Nothing else touches chrome.* or GM_*
  core/           registry (modules), router (SPA navigation), settings, page (URL -> page kind)
  api/            gate.ts (polite request gate), fanbox.ts (endpoints), cache.ts (IndexedDB post cache), types.ts
  services/       parse, naming, filters, history, queue (CDN downloads), job (crawl + queue), archive (task ZIP),
                  siteTheme (CSSOM colour remap), textExport, limits
  modules/        feature modules (basic, download, selection, extras, theme, qol) and index.ts (registration order)
  ui/             kit/ (shadcn-like primitives), panel.ts, settings.ts, widgets.ts, motion.ts, styles.ts, icons.ts
  i18n/           en.ts (source strings), index.ts (t, tx), format.ts (ICU-lite), catalog.ts (all keys)
locales/          ru.json, ja.json, ko.json, zh-CN.json, zh-TW.json
tests/            vitest (happy-dom + fake-indexeddb)
scripts/          build-ext.mjs, zip-ext.mjs, locale-template.mjs
dist/userscript/  committed, so the userscript can update from raw.githubusercontent.com
```

## Rules

- **Network politeness is a requirement, not a tuning knob.** Every api.fanbox.cc request goes
  through `RequestGate` (src/api/gate.ts): serialized, interval ≥ 1 s (0.3 s only with the advanced,
  off-by-default `download.fastMode`), Retry-After honoured, global backoff on 429/503/failed fetch,
  403/404 not retried. Do not add parallel API calls or a second client; use `getApi()`.
  The CDN queue stays at ≤ 3 slots (`MAX_CONCURRENCY`).
- Prefer fewer requests to faster ones: cache, "only new", skip restricted posts, read comments only
  when the module is on.
- Platform differences go behind `Platform` (src/platform/types.ts).
- A feature is a module (`PfdModule` in src/core/types.ts): settings are declared there, read with
  `getModuleSetting(id, key)`, stored as `mod.<id>.<key>` in one `pfd.settings` object. Modules can be
  switched off unless `locked`; `requires` switches a module off with its dependency.
- Modules register panel actions in `setup` (`registerAction`); setup runs on the first page where the
  module mounts.
- Router: no timers or polling. It reacts to `popstate` and one MutationObserver; our own nodes carry
  `data-pfd` or live in `#pfd-root` so they never wake it.
- Text: English in code. Interface strings go to `src/i18n/en.ts` and are read with `t(key)`; module
  names and setting labels stay in the module definition and are translated through
  `mod.<id>.name|description|setting.<key>[.hint|.option.<value>]` (`tx`). Run `npm run check-locales`
  after adding strings; `ru` must stay complete.
- Animations go through `src/ui/motion.ts` (respects reduced motion and the setting). Never wait only
  on `Animation.finished`: background tabs may not settle it; `animate()` has a timer fallback.
- Background tabs do not run `requestAnimationFrame`: anything that must update while hidden (the tab
  title) uses timers.

## Versions

The version lives only in `package.json` (userscript `@version`, extension manifest and `__PFD_VERSION__`
come from it). Bump it with every push that changes `dist/userscript`, or Tampermonkey and friends never
update: patch (6.1.0 → 6.1.1) for fixes, minor (6.1.x → 6.2.0) for features. Plain numbers only: the
Chrome manifest refuses `-beta` suffixes. Add the changes under a matching heading in CHANGELOG.md.

## Gate

```powershell
npm run gate
```

typecheck → vitest → locale check → extension build → userscript builds. Commit `dist/userscript`
after a release build (the minified script is what users auto-update from).

## Testing on fanbox.cc

Unit tests cover naming, filters, the gate, parsing, the queue, history and the job pipeline (fake API).
For a live check, load the userscript build in a manager, or inject it into the page with GM_* shims;
keep live tests small (one post, filters narrowing a creator to a few posts) and never mass-download.

## Archive and site theme

- `services/archive.ts`: one ZIP per task. Streams into a `FileSystemFileHandle` when the user picked one
  (`showSaveFilePicker` needs a click, so `startJob` asks first), otherwise builds parts in memory. Files go
  to the history only when their archive or part is on disk (`onCommit`).
- `services/siteTheme.ts`: reads page rules through the CSSOM and maps colours to `--pfd-t-*` roles. Keep
  it free of DOM side effects (tests feed it fake rules); `modules/theme.ts` owns the `<style>` element and
  re-themes when the rule count changes (checked in `update`, no polling).
