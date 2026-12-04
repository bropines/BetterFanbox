// Packs dist/extension into dist/better-fanbox-<version>.zip (for the Chrome Web Store and AMO).
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { zipSync } from 'fflate';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const dir = join(root, 'dist', 'extension');
// The version the extension was built with (scripts/version.mjs)
const { version } = JSON.parse(readFileSync(join(root, 'dist', 'extension', 'manifest.json'), 'utf8'));

const files = {};
const walk = (path) => {
  for (const name of readdirSync(path)) {
    const full = join(path, name);
    if (statSync(full).isDirectory()) walk(full);
    else files[relative(dir, full).replace(/\\/g, '/')] = readFileSync(full);
  }
};
walk(dir);
const out = join(root, 'dist', `better-fanbox-${version}.zip`);
writeFileSync(out, zipSync(files, { level: 9 }));
console.log(`${Object.keys(files).length} files -> ${relative(root, out)}`);
