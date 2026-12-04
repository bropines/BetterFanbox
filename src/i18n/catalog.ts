import type { PfdModule } from '../core/types';
import { en } from './en';

/**
 * Every translatable string with its English text: the interface strings of en.ts plus the names,
 * descriptions, setting labels, hints and option labels of the modules (`mod.<id>.…`). The locale
 * check and the template for translators are built from this.
 */
export function catalog(modules: readonly PfdModule[]): Record<string, string> {
  const out: Record<string, string> = { ...en };
  for (const m of modules) {
    out[`mod.${m.id}.name`] = m.name;
    if (m.description) out[`mod.${m.id}.description`] = m.description;
    for (const s of m.settings ?? []) {
      const base = `mod.${m.id}.setting.${s.key}`;
      out[base] = s.label;
      if (s.hint) out[`${base}.hint`] = s.hint;
      // Language names stay in their own language
      if (m.id === 'core' && s.key === 'lang') {
        out[`${base}.option.auto`] = s.options![0]!.label;
        continue;
      }
      for (const o of s.options ?? []) out[`${base}.option.${o.value}`] = o.label;
      for (const [v, text] of Object.entries(s.optionHints ?? {})) out[`${base}.option.${v}.hint`] = text;
    }
  }
  return out;
}

/** Placeholder names of a message: `{name}` and the variable of `{n, plural, …}`. */
export function placeholders(message: string): string[] {
  const names = new Set<string>();
  for (const match of message.matchAll(/\{\s*([A-Za-z_][\w]*)\s*(?:,|\})/g)) names.add(match[1]!);
  return [...names].sort();
}
