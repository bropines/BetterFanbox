// Packs dist/extension into dist/pixiv-fanbox-downloader-<version>.zip (for the Chrome Web Store and AMO).
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { zipSync } from 'fflate';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const dir = join(root, 'dist', 'extension');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const files = {};
const walk = (path) => {
  for (const name of readdirSync(path)) {
    const full = join(path, name);
    if (statSync(full).isDirectory()) walk(full);
    else files[relative(dir, full).replace(/\\/g, '/')] = readFileSync(full);
  }
};
walk(dir);
const out = join(root, 'dist', `pixiv-fanbox-downloader-${version}.zip`);
writeFileSync(out, zipSync(files, { level: 9 }));
console.log(`${Object.keys(files).length} files -> ${relative(root, out)}`);
