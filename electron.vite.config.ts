import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

const alias = {
  '@core': resolve(__dirname, 'src/core'),
  '@logging': resolve(__dirname, 'src/logging'),
  '@ui': resolve(__dirname, 'src/ui'),
  '@render': resolve(__dirname, 'src/render'),
  '@audio': resolve(__dirname, 'src/audio'),
};

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as {
  version: string;
};

export default defineConfig({
  main: {
    resolve: { alias },
    // The app version comes from package.json, whatever way the app is started.
    define: { __VOXMOTION_VERSION__: JSON.stringify(pkg.version) },
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          heicWorker: resolve(__dirname, 'src/library/heicWorker.ts'),
          // Separate entry: runs in an Electron utility process (see renderService.ts).
          renderWorker: resolve(__dirname, 'src/main/renderWorker.ts'),
        },
      },
    },
  },
  preload: {
    resolve: { alias },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: { alias },
    plugins: [react()],
  },
});
