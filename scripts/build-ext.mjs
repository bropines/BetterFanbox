// Builds the browser extension (MV3, one folder for Chrome and Firefox) into dist/extension.
// Content script and background are separate IIFE bundles: content scripts cannot be ES modules,
// and an IIFE background works both as a Chrome service worker and as Firefox background scripts.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

const root = new URL('..', import.meta.url);
const out = new URL('dist/extension/', root);
const { version } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
const REPO = 'https://github.com/bropines/PixivFanboxDownloader';

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const entries = [
  { name: 'content', entry: 'src/entries/content.ts' },
  { name: 'background', entry: 'src/entries/background.ts' },
];

for (const { name, entry } of entries) {
  await build({
    configFile: false,
    logLevel: 'warn',
    root: new URL('.', root).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
    define: { __PFD_VERSION__: JSON.stringify(version), __PFD_TARGET__: JSON.stringify('extension') },
    publicDir: false,
    build: {
      outDir: 'dist/extension/js',
      emptyOutDir: false,
      target: 'es2022',
      minify: true,
      sourcemap: false,
      lib: { entry, formats: ['iife'], name: `pfd_${name}`, fileName: () => `${name}.js` },
    },
  });
}

cpSync(new URL('public/', root), out, { recursive: true });

const icons = { 16: 'icons/logo16.png', 32: 'icons/logo32.png', 48: 'icons/logo48.png', 128: 'icons/logo128.png' };
const manifest = {
  manifest_version: 3,
  name: 'Pixiv Fanbox Downloader',
  version,
  description: '__MSG_extDescription__',
  default_locale: 'en',
  icons,
  action: { default_icon: icons, default_title: 'Pixiv Fanbox Downloader' },
  content_scripts: [
    {
      js: ['js/content.js'],
      matches: ['https://*.fanbox.cc/*'],
      exclude_matches: ['https://api.fanbox.cc/*', 'https://downloads.fanbox.cc/*'],
      run_at: 'document_idle',
    },
  ],
  background: {
    service_worker: 'js/background.js',
    scripts: ['js/background.js'],
    preferred_environment: ['service_worker'],
  },
  permissions: ['downloads', 'storage', 'unlimitedStorage', 'notifications'],
  host_permissions: ['https://*.fanbox.cc/*', 'https://pixiv.pximg.net/*'],
  web_accessible_resources: [{ resources: ['images/cardMask.png', 'icons/logo128.png'], matches: ['https://*.fanbox.cc/*'] }],
  homepage_url: REPO,
  browser_specific_settings: {
    gecko: {
      id: 'pixiv-fanbox-downloader-rework@bropines',
      strict_min_version: '128.0',
      data_collection_permissions: { required: ['none'] },
    },
  },
};
writeFileSync(new URL('manifest.json', out), JSON.stringify(manifest, null, 2) + '\n');
console.log(`extension ${version} -> dist/extension`);
