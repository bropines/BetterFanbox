import { beforeAll, describe, expect, it } from 'vitest';
import { registerModule, resetRegistryForTests } from '../src/core/registry';
import { catalog } from '../src/i18n/catalog';
import { MODULES } from '../src/modules';
import { PRESETS } from '../src/services/siteTheme';
import { backdropSample, panelPreview, sitePreview } from '../src/ui/previews';

describe('setting previews', () => {
  beforeAll(() => {
    resetRegistryForTests();
    for (const m of MODULES) registerModule(m);
  });

  it('every option of a setting with tiles draws a sample', () => {
    for (const m of MODULES)
      for (const s of m.settings ?? [])
        if (s.optionPreview) for (const o of s.options ?? []) expect(s.optionPreview(o.value), `${m.id}.${s.key}=${o.value}`).toBeInstanceOf(HTMLElement);
  });

  it('option examples belong to real options and go to translators', () => {
    const strings = catalog(MODULES);
    for (const m of MODULES)
      for (const s of m.settings ?? [])
        for (const v of Object.keys(s.optionHints ?? {})) {
          expect(s.options?.some((o) => o.value === v), `${m.id}.${s.key}=${v}`).toBe(true);
          expect(strings[`mod.${m.id}.setting.${s.key}.option.${v}.hint`]).toBeTruthy();
        }
  });

  it('draws the theme mock-ups with the palette variables', () => {
    const p = PRESETS[0]!;
    const page = sitePreview(p, { kind: 'aurora' }, 80);
    expect(page.style.getPropertyValue('--pfd-t-accent')).toBe(p.accent);
    expect(page.querySelector('.pfd-sitepv__btn')).not.toBeNull();
    expect(backdropSample(p, { kind: 'image' }).querySelector('svg')).not.toBeNull();
    expect(panelPreview().querySelector('.pfd-lookpv__dock')).not.toBeNull();
  });
});

describe('colour picker maths', async () => {
  const { hexToHsv, hsvToHex, normalizeHex } = await import('../src/ui/colorPicker');
  it('normalizes hex', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex('ff6f91')).toBe('#ff6f91');
    expect(normalizeHex('#12345')).toBeNull();
    expect(normalizeHex('red')).toBeNull();
  });
  it('round-trips through HSV', () => {
    for (const hex of ['#ff6f91', '#000000', '#ffffff', '#0096fa', '#22c55e', '#7f7f7f', '#b5651d']) expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    expect(hexToHsv('#ff0000')).toEqual({ h: 0, s: 1, v: 1 });
    expect(hsvToHex({ h: 120, s: 1, v: 1 })).toBe('#00ff00');
  });
});
