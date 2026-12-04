# BetterFanbox

English · [Русский](README.md)

Downloads images, files, post text and fan cards from pixiv FANBOX: one post, selected posts, a whole
creator, a tag, your supporting feed or every creator you follow. It can also recolour the site: dark and
light palettes, backdrops, and an export of the theme to Stylus.

Formerly Pixiv Fanbox Downloader. It grew out of [the extension by xuejianxianzun](https://github.com/xuejianxianzun/PixivFanboxDownloader):
everything the original did is kept, the code is rewritten as modules, the extension and the userscript build
from one codebase, and networking is gentle. More Fanbox improvements land here, not only downloads.

## Install

**Userscript** (Tampermonkey, Violentmonkey, ScriptCat, AdGuard):
[better-fanbox.user.js](https://raw.githubusercontent.com/bropines/BetterFanbox/complex-rework/dist/userscript/better-fanbox.user.js).
For Greasy Fork / Sleazy Fork there is an unminified build, `dist/userscript/better-fanbox.greasyfork.user.js`.

**Extension** (Chrome, Edge, Firefox 128+): build it (`npm run build:ext`) and load `dist/extension`
unpacked, or take the ZIP from `npm run zip`.

By default a task is saved as **one archive**. Chrome and Edge ask where to save it and write it to disk
while downloading, so its size has no limit. Firefox builds it in memory and saves it in parts (1 GB by default).

Next to "Download" there are two more buttons:
- "Files in folders", as in the old versions. Tampermonkey and ScriptCat save into folders; Violentmonkey and
  AdGuard cannot make folders, so there each post goes into its own ZIP (setting "One ZIP per post");
- "Only list": read the posts first, then choose how to save (archive or files).

The default is in the settings (Downloading → Save as).

## Use

A button sits at the bottom right of every fanbox.cc page (Alt+X). It opens a panel with the actions
for the current page:

| Page | Actions |
| --- | --- |
| Post | This post (Alt+Q), all posts of the creator, fan card |
| Creator, post list, tag | All or only new posts, posts with the tag; checkboxes on cards |
| Home, supporting feed | Supporting feed, all followed creators, all fan cards |

Post cards on creator pages get checkboxes: click selects a post, Shift+click selects a range, Ctrl+click
selects a card without opening it. A "Download" bar appears at the bottom.

While a task runs, the panel shows its steps, counters, the current file and an activity feed. When
Fanbox asks to slow down, it shows how long the wait is. Files that failed can be retried at the end, and
their list (with addresses and errors) saved.

## Modules

Every module can be switched off in the settings (Modules tab).

| Module | Default | What it does |
| --- | --- | --- |
| General, Downloading, File names | always | Language, theme, animations, button position; how and where to save |
| Download this post | on | Button on post pages, Alt+Q |
| Download a creator | on | All posts of a creator, or only the new ones |
| Select posts | on | Checkboxes on cards, Shift/Ctrl |
| Download a tag, supported, followed creators | on | The other sources |
| Filters | on (all open) | File types, free/paid, plan price, ID, dates, words in titles and file names |
| Save post text | off | TXT or a standalone HTML page next to the files |
| Save external links | on | Google Drive, MEGA and embeds into a text file |
| Save comments | off | Comments into the text file (extra API requests) |
| Save cover image | on | The cover, also for posts you cannot open |
| Download history | on | Skips what was saved, "only new", import and export |
| Resume interrupted tasks | on | Offers to continue when a page was closed mid-task |
| Daily limit | on, 10 GiB | Pauses after that much in a day |
| Fan cards | on | Your supporter card, drawn as Fanbox draws it |
| Notifications | on | A notification at the end and progress in the tab title |
| Site theme | off | Recolours Fanbox: 10 palettes and custom colours, accent, backdrops (gradients, patterns, your picture), extra CSS, Stylus export |
| One address for creators | off | Opens creator.fanbox.cc at www.fanbox.cc/@creator |
| Tips and what is new | on | A tip on first start and a note after an update |

### Site theme

Fanbox has no CSS variables and its class names change between builds. So the module reads the page's own
rules and sorts each colour into a role: page, card, raised surface, border, text, secondary text, accent.
A palette sets those roles, and new parts of the page are recoloured as they appear.

Palettes: dark, midnight (OLED black), dim blue, Nord, dusk, forest, rose, coffee, sepia, soft light, or your
own colours. The accent replaces Fanbox blue. Backdrops: aurora, nebula, sunset, ocean, dots, grid, or your
picture (a link or a file) with dimming and blur; cards over a backdrop turn translucent.

"Export for Stylus" saves the theme as a `.user.css` file. Stylus installs it when you open the file in the
browser (allow Stylus access to file URLs), or copy the CSS and paste it into a new style. It is a snapshot:
export again after Fanbox updates.

### Name templates

Defaults: `fanbox/{user}/{date}-{title}/{index}` for images and `fanbox/{user}/{date}-{title}/{name}` for
other files. `/` makes folders. Tokens: `{user}` `{creator_id}` `{user_id}` `{postid}` `{title}` `{date}`
`{task_date}` `{index}` `{name}` `{ext}` `{tags}` `{fee}` `{PVA}`. The settings show a live preview, and good
templates can be saved and picked again in one click. Inside an archive the leading `fanbox/` folder is dropped.

## Networking: gentle with your account

Frequent requests can get a Fanbox account limited, so:

- API requests go **one at a time**, at least 1 second apart (±20 % jitter).
- On 429/503 it waits as long as `Retry-After` says and slows down **globally**: 60 seconds up to
  10 minutes, the interval grows up to ×8 and recovers after 10 good answers.
- 403/404 are skipped at once; retries are bounded.
- Files come from the CDN on at most 3 slots.
- Speed comes from making fewer requests, not faster ones:
  - an IndexedDB post cache (by id and update time);
  - "only new" stops reading a creator at what you already have;
  - posts your plan does not unlock are not requested at all (the cover comes from the list);
  - comments are read only when their module is on;
  - post lists are read in pages of 300.
- "Faster API requests" (0.3 s) exists only in the advanced settings, off by default, marked as risky.

## Development

```powershell
bun install   # npm install works too
npm run gate  # typecheck, tests, locale check, both builds
```

| Command | What it does |
| --- | --- |
| `npm run build:ext` | MV3 extension in `dist/extension` |
| `npm run build:userscript` | userscript and the Greasy Fork build in `dist/userscript` |
| `npm run zip` | extension ZIP |
| `npm test` | vitest |
| `npm run check-locales` | locale check |
| `npm run locales:template` | `locales/_template.json` for translators |

How the code is laid out: [AGENTS.md](AGENTS.md).

### Translations

English lives in the code (`src/i18n/en.ts` and the module definitions); other languages are
`locales/<code>.json`. Russian is translated by hand. Chinese (Simplified and Traditional), Japanese and
Korean are machine translations that reuse the old version's terms; corrections are welcome. Missing
strings show in English. To add a language, copy `locales/_template.json`,
translate it and register the file in `src/i18n/index.ts`.

## License and credits

GPL-3.0-or-later, like the original.

- Original extension: [xuejianxianzun](https://github.com/xuejianxianzun/PixivFanboxDownloader) (GPL-3.0).
  The fan card drawing and its logos come from there.
- UI kit and the message formatter are ported from kemono-download-button (bropines, MIT).
- Rework: bropines.
