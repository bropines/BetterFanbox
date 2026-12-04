# Changelog

The history of the original extension (versions up to 5.x) is in [CHANGELOG-legacy.md](CHANGELOG-legacy.md).

## 6.0.0 (unreleased): the rework

A new codebase; settings and history of 5.x are not migrated automatically, but the old history
export (`[{url}]`) can be imported.

### Added

- Userscript build (Tampermonkey, Violentmonkey, ScriptCat, AdGuard) next to the MV3 extension for
  Chrome and Firefox, from one codebase. An unminified build for Greasy Fork / Sleazy Fork.
- Modules that can be switched off one by one; a Modules tab in the settings.
- New panel: a dock button (Alt+X), actions for the current page, task steps, counters, current file,
  rate-limit countdown and an activity feed. Settings dialog with tabs, search and a live file name preview.
- Checkboxes on post cards with Shift (range) and Ctrl selection; download the selection.
- Download by tag; "only new posts" for creators.
- Post text as TXT or a standalone HTML page; comments into the text file (optional).
- Resume an interrupted task; desktop notification and progress in the tab title.
- One ZIP per post where the download method cannot make folders.
- Russian translation; locale files in `locales/`, a locale check and a template for translators.

### Changed

- Networking: API requests strictly one at a time with ≥ 1 s pauses, Retry-After and global backoff
  on 429/503, no retries on 403/404, at most 3 CDN downloads at once.
- Fewer requests: IndexedDB post cache, posts your plan does not unlock are not requested (their cover
  comes from the list), creator lists read 300 posts per page, comments only when wanted.
- History shared by all fanbox.cc subdomains; stores files and finished posts (for "only new").
- File name templates: fixed double slashes and stray "undefined" in names.
- Navigation is detected without polling.

### Removed

- Background image, bold keywords, unified URL option, the old log window, shop downloads and other
  unused code.
