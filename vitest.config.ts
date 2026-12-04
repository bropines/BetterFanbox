import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __PFD_VERSION__: JSON.stringify('test'), __PFD_TARGET__: JSON.stringify('test') },
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
  },
});
