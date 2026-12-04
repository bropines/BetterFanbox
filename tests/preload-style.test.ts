import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { installedPreload, PRELOAD_STYLE_REVISION, preloadUserCss, READY_ATTR } from '../src/services/preloadStyle';
import { PRESETS } from '../src/services/siteTheme';

const file = join(__dirname, '..', 'extras', 'pfd-preload.user.css');
const css = preloadUserCss();

// `PFD_WRITE_PRELOAD=1 vitest run tests/preload-style.test.ts` (npm run preload-style) rewrites the file
if (process.env.PFD_WRITE_PRELOAD) writeFileSync(file, css);

describe('preload userstyle', () => {
  it('extras/pfd-preload.user.css is up to date (npm run preload-style)', () => {
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe(css);
  });

  it('offers every preset and reports its revision', () => {
    for (const p of PRESETS) expect(css).toContain(`--pfd-preload-palette:${p.id};--pfd-pre-bg:${p.bg}`);
    expect(css).toContain(`--pfd-preload: ${PRELOAD_STYLE_REVISION};`);
    expect(css).toContain(`@version      ${PRELOAD_STYLE_REVISION}.0.0`);
    expect(css).toContain(`html:not([${READY_ATTR}])`);
    expect(css.match(/^@var /gm)).toHaveLength(6);
  });

  it('reads the installed revision and palette from <html>', () => {
    expect(installedPreload()).toEqual({ revision: 0, palette: '' });
    const root = document.documentElement;
    root.style.setProperty('--pfd-preload', '1');
    root.style.setProperty('--pfd-preload-palette', 'nord');
    expect(installedPreload()).toEqual({ revision: 1, palette: 'nord' });
    root.style.removeProperty('--pfd-preload');
    root.style.removeProperty('--pfd-preload-palette');
  });
});
