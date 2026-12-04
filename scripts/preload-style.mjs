// Writes extras/pfd-preload.user.css from src/services/preloadStyle.ts (the test compares the two).
import { spawnSync } from 'node:child_process';

const result = spawnSync('npx', ['vitest', 'run', 'tests/preload-style.test.ts'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, PFD_WRITE_PRELOAD: '1' },
});
process.exit(result.status ?? 1);
