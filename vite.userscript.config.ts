import { defineConfig } from 'vite';
import monkey from 'vite-plugin-monkey';

import { resolveVersion } from './scripts/version.mjs';

// MAJOR.MINOR from package.json, PATCH from the commit count (scripts/version.mjs)
const version = resolveVersion();
const REPO = 'https://github.com/bropines/BetterFanbox';
const RAW = `${REPO}/raw/complex-rework/dist/userscript`;

export default defineConfig(({ mode }) => {
  // Greasy Fork / Sleazy Fork require readable code: same script, not minified, own update URLs
  const forks = mode === 'greasyfork';
  const fileName = forks ? 'better-fanbox.greasyfork.user.js' : 'better-fanbox.user.js';
  return {
    define: { __PFD_VERSION__: JSON.stringify(version), __PFD_TARGET__: JSON.stringify('userscript') },
    publicDir: false,
    build: {
      outDir: 'dist/userscript',
      emptyOutDir: false,
      minify: !forks,
    },
    plugins: [
      monkey({
        entry: 'src/entries/userscript.ts',
        userscript: {
          name: 'BetterFanbox',
          namespace: REPO,
          version,
          description: {
            '': 'pixivFANBOX, better: download posts, images and files (one post, a creator, supported creators, a tag) as an archive or folders; site themes.',
            ru: 'pixivFANBOX, только лучше: скачивание постов, картинок и файлов (пост, автор, поддерживаемые, тег) архивом или по папкам; темы сайта.',
          },
          author: 'bropines (rework), xuejianxianzun (original)',
          license: 'GPL-3.0-or-later',
          homepage: REPO,
          supportURL: `${REPO}/issues`,
          ...(forks ? {} : { downloadURL: `${RAW}/${fileName}`, updateURL: `${RAW}/better-fanbox.meta.js` }),
          icon: 'https://www.fanbox.cc/favicon.ico',
          match: ['https://*.fanbox.cc/*'],
          exclude: ['https://api.fanbox.cc/*', 'https://downloads.fanbox.cc/*'],
          connect: ['downloads.fanbox.cc', 'pixiv.pximg.net', 'api.fanbox.cc', 'raw.githubusercontent.com'],
          grant: [
            'GM_download',
            'GM_xmlhttpRequest',
            'GM_getValue',
            'GM_setValue',
            'GM_deleteValue',
            'GM_registerMenuCommand',
            'GM_notification',
            'GM_info',
          ],
          'run-at': 'document-start',
          noframes: true,
        },
        build: {
          fileName,
          metaFileName: forks ? false : 'better-fanbox.meta.js',
          autoGrant: false,
        },
      }),
    ],
  };
});
