import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import monkey from 'vite-plugin-monkey';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const REPO = 'https://github.com/bropines/PixivFanboxDownloader';
const RAW = `${REPO}/raw/complex-rework/dist/userscript`;

export default defineConfig(({ mode }) => {
  // Greasy Fork / Sleazy Fork require readable code: same script, not minified, own update URLs
  const forks = mode === 'greasyfork';
  const fileName = forks ? 'pixiv-fanbox-downloader.greasyfork.user.js' : 'pixiv-fanbox-downloader.user.js';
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
          name: 'Pixiv Fanbox Downloader',
          namespace: REPO,
          version,
          description: {
            '': 'Download posts, images and files from pixivFANBOX: one post, a creator, your supported creators or a tag.',
            ru: 'Скачивание постов, картинок и файлов с pixivFANBOX: один пост, автор, все поддерживаемые авторы или тег.',
          },
          author: 'bropines (rework), xuejianxianzun (original)',
          license: 'GPL-3.0-or-later',
          homepage: REPO,
          supportURL: `${REPO}/issues`,
          ...(forks ? {} : { downloadURL: `${RAW}/${fileName}`, updateURL: `${RAW}/pixiv-fanbox-downloader.meta.js` }),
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
          'run-at': 'document-idle',
          noframes: true,
        },
        build: {
          fileName,
          metaFileName: forks ? false : 'pixiv-fanbox-downloader.meta.js',
          autoGrant: false,
        },
      }),
    ],
  };
});
