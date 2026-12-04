// The build version: MAJOR.MINOR from package.json, PATCH counted from git.
//
// PATCH = commits since package.json's version line last changed, plus one while the sources have
// uncommitted changes (the build is for the commit about to be made). So every pushed build gets a
// higher number without anyone editing it, and userscript managers update. Raise MINOR (or MAJOR) by
// hand in package.json for a feature release: the count starts again from 0 at that commit.
// Without git (a source archive) the version in package.json is used as written.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

function git(...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).trim();
}

/** @returns {string} */
export function resolveVersion() {
  const declared = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  const [major, minor] = String(declared).split('.');
  try {
    const base = git('log', '-1', '--format=%H', '-G', '"version"', '--', 'package.json');
    if (!base) return declared;
    const count = Number(git('rev-list', '--count', `${base}..HEAD`));
    // Build output (dist) does not count: it is what a build writes
    const dirty = git('status', '--porcelain', '--', '.', ':(exclude)dist') !== '';
    return `${major}.${minor}.${count + (dirty ? 1 : 0)}`;
  } catch {
    return declared;
  }
}

// `node scripts/version.mjs` prints it
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) console.log(resolveVersion());
