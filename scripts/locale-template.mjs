// Writes locales/_template.json: every string with its English text, for translators.
import { spawnSync } from 'node:child_process';

const result = spawnSync('npx', ['vitest', 'run', 'tests/locales.test.ts'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, PFD_LOCALE_TEMPLATE: '1' },
});
process.exit(result.status ?? 1);
