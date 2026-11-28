import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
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

function releaseGuard(): Plugin {
  let enabled = false;
  return {
    name: 'voxmotion-release-guard',
    configResolved(config) {
      enabled = config.isProduction;
    },
    generateBundle(_options, bundle) {
      if (!enabled) return;
      for (const entry of Object.values(bundle)) {
        if (entry.type !== 'chunk') continue;
        for (const id of Object.keys(entry.modules)) {
          if (/[/\\](?:dev|__fixtures__|__tests__)[/\\]/.test(id)) {
            this.error('Release imports development-only module: ' + id);
          }
        }
      }
    },
  };
}

export default defineConfig({
  main: {
    plugins: [releaseGuard()],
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
    plugins: [releaseGuard()],
    resolve: { alias },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: { alias },
    plugins: [react(), releaseGuard()],
  },
});
