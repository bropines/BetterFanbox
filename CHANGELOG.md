# Changelog

The history of the original extension (versions up to 5.x) is in [CHANGELOG-legacy.md](CHANGELOG-legacy.md).

## 6.1.0

### Added

- "Which posts" in the panel: all, a date range (week / month / 3 months / year presets), an ID range or the
  newest N. A date range stops paging at the first page older than the range. "Only list" shows the found
  posts with checkboxes and search before anything downloads, and saves the list as JSON.
- Scanning reads the list pages first (up to 300 posts per request), then the posts, with progress:
  list page N of M, post N of M, creator N of M. "Only list" now needs no post requests at all: posts
  are read only for what you keep. The collected list survives a page reload (reopen it from the toast).
- Panel: drag it by the header (double-click puts it back); themes from the site theme presets or
  "like the site theme", accent colour, corners; download button size and colour.
- Hovering the download button shows a settings shortcut beside it.
- Name templates are built from blocks: drag tokens, folder dividers and text to reorder them, × or
  Backspace removes, double-click edits text, Alt+arrows move. A click on a token in the list adds it where
  the cursor is (Ctrl+click copies). The old text field is one click away.
- Long paths on Windows: names are shortened to fit the "Longest path" setting (the longest part first, the
  extension kept), every name to 250 characters and bytes, and reserved names (CON, NUL, COM1…) get a `_`.
  "Auto" turns it on only on Windows.
- No white flash before the site theme: the script now starts at document start and first of all puts the
  last theme (cached in the site's localStorage) on the page. In the extension this is before the page is
  drawn; userscript managers are almost always in time too.
- Parts of Fanbox that load their styles late no longer flash white: the theme themes new rules before
  they are drawn (appended, not a rebuild) and remembers every rule it has seen, so the next visit starts
  with them in place.
- Optional "no flash on load" userstyle (`extras/pfd-preload.user.css`, for Stylus or AdGuard): paints Fanbox in
  the site theme palette from the first frame and hides the light layout until the script applies the theme
  (2 s at most). The site theme settings show whether it is installed, outdated, or set to another palette.
- Colour settings open a picker in the panel theme instead of the white system one: shade square, hue
  strip, hex field, the eyedropper (Chrome, Edge) and ready colours from the accents and palettes.
- Language switch redraws in place, without reopening the settings dialog.
- Newest N skips the place of a pinned post (Fanbox lists it first whatever its date).
- Settings show what they change: colour, size, corner and position choices are tiles with a sample;
  options like "Save as" or "When a file already exists" show an example for the chosen one; the
  Interface tab has a live mock-up of the panel and button, the site theme a mini Fanbox page.
- The download button can be dragged too, and the panel follows it: it opens next to the button and moves
  with it; dragging the panel by its header takes the button along. Picking a corner in the settings or
  double-clicking the panel header puts both back.

### Fixed

- The page froze when the language was changed while the panel or settings were open.
- Task buttons no longer get cut off in a narrow panel.
- Room under the last block of the settings list.
- Dragging the download button quickly no longer loses it when the pointer leaves the button.
- The dragged button keeps its place after a page reload.

### Build

- The last version number counts commits by itself (scripts/version.mjs), so every pushed build updates in userscript managers.

## 6.0.0: the rework, renamed BetterFanbox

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
- One archive per task by default: streamed to a file you pick in Chrome and Edge (any size), saved in
  parts elsewhere. "Files in folders" and "Only list, choose later" next to every Download button.
- Site theme module: 10 palettes and custom colours, accent colour, gradient, pattern or picture backdrops,
  extra CSS, export to Stylus (UserCSS).
- Language changes apply at once, the settings dialog included.
- Back from 5.x: saved name templates, "ask every time" on file conflicts, retry failed files and save
  their list, downloads per day for 30 days, unified creator addresses, a tip on first start and a note
  after updates.

### Changed

- Networking: API requests strictly one at a time with ≥ 1 s pauses, Retry-After and global backoff
  on 429/503, no retries on 403/404, at most 3 CDN downloads at once.
- Fewer requests: IndexedDB post cache, posts your plan does not unlock are not requested (their cover
  comes from the list), creator lists read 300 posts per page, comments only when wanted.
- History shared by all fanbox.cc subdomains; stores files and finished posts (for "only new").
- Userscript downloads now count their size, so the daily limit works there too.
- File name templates: fixed double slashes and stray "undefined" in names.
- Navigation is detected without polling.

### Removed

- The old panel's background picture (the site theme has backdrops now), bold keywords, the old log
  window and the unfinished shop page.
