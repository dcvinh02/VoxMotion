#!/usr/bin/env node
/**
 * Bundles the Remotion composition (src/render/composition) into out/remotion-bundle at build
 * time. The packaged app only serves these static files; it never runs webpack.
 */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { bundle } from '@remotion/bundler';

const root = join(import.meta.dirname, '..');
const outDir = join(root, 'out', 'remotion-bundle');
rmSync(outDir, { recursive: true, force: true });

const started = Date.now();
await bundle({
  entryPoint: join(root, 'src', 'render', 'composition', 'index.ts'),
  outDir,
  enableCaching: false,
  // The bundle must work offline: everything (fonts included) is inside outDir.
  publicDir: null,
  onProgress: () => {},
  webpackOverride: (config) => ({
    ...config,
    resolve: {
      ...config.resolve,
      alias: {
        ...(config.resolve?.alias ?? {}),
        '@core': join(root, 'src', 'core'),
        '@logging': join(root, 'src', 'logging'),
      },
    },
  }),
});
console.log(`bundle-remotion: OK in ${Math.round((Date.now() - started) / 100) / 10}s → ${outDir}`);
