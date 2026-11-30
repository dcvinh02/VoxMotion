#!/usr/bin/env node
/**
 * Bundles the Remotion composition (src/render/composition) into out/remotion-bundle at build
 * time. The packaged app only serves these static files; it never runs webpack.
 */
import { rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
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
// Remotion embeds its build cwd in the offline player and webpack source maps.
for (const file of readdirSync(outDir)) {
  if (!file.endsWith('.html') && !file.endsWith('.map')) continue;
  const path = join(outDir, file);
  const source = readFileSync(path, 'utf8');
  const portable = source
    .replaceAll(JSON.stringify(root).slice(1, -1), '.')
    .replaceAll(root.replaceAll('\\', '/'), '.');
  if (portable !== source) writeFileSync(path, portable);
}
console.log(`bundle-remotion: OK in ${Math.round((Date.now() - started) / 100) / 10}s → ${outDir}`);
