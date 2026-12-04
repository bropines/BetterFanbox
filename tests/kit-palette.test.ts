import { describe, expect, it } from 'vitest';
import { mixHex, paletteTokens, readableOn } from '../src/ui/kitPalette';
import { PRESETS } from '../src/services/siteTheme';

describe('panel palettes', () => {
  it('mixes and picks readable text', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(readableOn('#ffffff')).toBe('#111111');
    expect(readableOn('#0096fa')).toBe('#ffffff');
    expect(readableOn('#eab308')).toBe('#111111');
  });

  it('turns every preset into plain hex tokens', () => {
    for (const preset of PRESETS) {
      const vars = paletteTokens(preset);
      expect(vars['--pfd-background']).toBe(preset.bg);
      expect(vars['--pfd-primary']).toBe(preset.accent);
      for (const key of ['--pfd-border', '--pfd-muted', '--pfd-muted-foreground']) expect(vars[key]).toMatch(/^#[0-9a-f]{6}$/);
      expect(vars['--pfd-check']).toContain('data:image/svg+xml');
    }
  });
});
