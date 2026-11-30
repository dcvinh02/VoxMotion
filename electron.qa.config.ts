// This config is only used by package:qa. The standard release config always keeps its release guard.
import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import base from './electron.vite.config';

const sections = ['main', 'preload', 'renderer'] as const;
const config = Object.fromEntries(
  sections.map((name) => {
    const section = base[name]!;
    return [
      name,
      {
        ...section,
        define: { ...section.define, 'import.meta.env.DEV': 'true' },
        plugins: (section.plugins ?? []).filter(
          (plugin) =>
            !(
              plugin &&
              typeof plugin === 'object' &&
              'name' in plugin &&
              plugin.name === 'voxmotion-release-guard'
            ),
        ),
        build: { ...section.build, outDir: resolve('release/qa-out', name) },
      },
    ];
  }),
);
export default defineConfig(config);
