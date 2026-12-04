# Pixiv Fanbox Downloader

English · [Русский](README.md)

Downloads images, files, post text and fan cards from pixiv FANBOX: one post, selected posts, a whole
creator, a tag, your supporting feed or every creator you follow.

A rework of [the original extension by xuejianxianzun](https://github.com/xuejianxianzun/PixivFanboxDownloader):
modular code, an extension and a userscript from one codebase, and gentle networking.

## Install

**Userscript** (Tampermonkey, Violentmonkey, ScriptCat, AdGuard):
[pixiv-fanbox-downloader.user.js](https://raw.githubusercontent.com/bropines/PixivFanboxDownloader/complex-rework/dist/userscript/pixiv-fanbox-downloader.user.js).
For Greasy Fork / Sleazy Fork there is an unminified build, `dist/userscript/pixiv-fanbox-downloader.greasyfork.user.js`.

**Extension** (Chrome, Edge, Firefox 128+): build it (`npm run build:ext`) and load `dist/extension`
unpacked, or take the ZIP from `npm run zip`.

Tampermonkey and ScriptCat save into folders. Violentmonkey and AdGuard cannot make folders, so there
each post goes into one ZIP by default (setting "One ZIP per post").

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
Fanbox asks to slow down, it shows how long the wait is.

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

### Name templates

Defaults: `fanbox/{user}/{date}-{title}/{index}` for images and `fanbox/{user}/{date}-{title}/{name}` for
other files. `/` makes folders. Tokens: `{user}` `{creator_id}` `{user_id}` `{postid}` `{title}` `{date}`
`{task_date}` `{index}` `{name}` `{ext}` `{tags}` `{fee}` `{PVA}`. The settings show a live preview.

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
