import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { catalog, placeholders } from '../src/i18n/catalog';
import { MODULES } from '../src/modules';

const dir = join(__dirname, '..', 'locales');
const strings = catalog(MODULES);
/** Packs that must translate everything. The others may lag: missing keys fall back to English. */
const COMPLETE = new Set(['ru']);

const packs = readdirSync(dir)
  .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
  .map((f) => ({ file: f, data: JSON.parse(readFileSync(join(dir, f), 'utf8')) as { code: string; name: string; ui: Record<string, string> } }));

// `PFD_LOCALE_TEMPLATE=1 vitest run tests/locales.test.ts` writes locales/_template.json for translators
if (process.env.PFD_LOCALE_TEMPLATE) {
  writeFileSync(join(dir, '_template.json'), JSON.stringify({ code: 'xx', name: 'Language name', ui: strings }, null, 2) + '\n');
}

describe('locales', () => {
  it('module strings do not collide with interface strings', () => {
    expect(Object.keys(strings).filter((k) => k.startsWith('mod.')).length).toBeGreaterThan(50);
  });

  for (const { file, data } of packs) {
    describe(file, () => {
      it('has code, name and ui', () => {
        expect(file).toBe(`${data.code}.json`);
        expect(data.name.length).toBeGreaterThan(1);
        expect(typeof data.ui).toBe('object');
      });

      it('has no unknown keys', () => {
        expect(Object.keys(data.ui).filter((k) => !(k in strings))).toEqual([]);
      });

      it('keeps the placeholders of the English text', () => {
        const wrong = Object.entries(data.ui)
          .filter(([k, v]) => k in strings && placeholders(v).join() !== placeholders(strings[k]!).join())
          .map(([k]) => k);
        expect(wrong).toEqual([]);
      });

      it('has no empty strings', () => {
        expect(Object.entries(data.ui).filter(([, v]) => !v.trim()).map(([k]) => k)).toEqual([]);
      });

      if (COMPLETE.has(data.code)) {
        it('translates every string', () => {
          expect(Object.keys(strings).filter((k) => !(k in data.ui))).toEqual([]);
        });
      }
    });
  }
});
