import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@core': resolve(import.meta.dirname, 'src/core'),
      '@logging': resolve(import.meta.dirname, 'src/logging'),
      '@ui': resolve(import.meta.dirname, 'src/ui'),
      '@audio': resolve(import.meta.dirname, 'src/audio'),
      '@render': resolve(import.meta.dirname, 'src/render'),
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    exclude: ['**/node_modules/**', 'src/**/*.slow.test.ts'],
    environment: 'node',
    restoreMocks: true,
  },
});
