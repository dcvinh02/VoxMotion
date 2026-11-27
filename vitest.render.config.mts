import { defineConfig } from 'vitest/config';
import base from './vitest.config.mts';

/** Slow tests that really render videos (needs `npm run build` and `npm run prepare:render`). */
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ['src/**/*.slow.test.ts'],
    exclude: ['**/node_modules/**'],
    testTimeout: 600_000,
    hookTimeout: 600_000,
    fileParallelism: false,
  },
});
