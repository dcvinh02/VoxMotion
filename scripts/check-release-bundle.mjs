#!/usr/bin/env node
/**
 * Fails the build when development-only code ended up in the release bundle.
 * Every dev-only module carries DEV_ONLY_MARKER (src/ui/dev/marker.ts); mock/fixture code
 * added later must carry it too.
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const MARKERS = ['__VOXMOTION_DEV_ONLY__'];
const root = process.argv[2] ?? join(import.meta.dirname, '..', 'out');

if (!existsSync(root)) {
  console.error('check-release-bundle: no "out" folder. Run the build first.');
  process.exit(1);
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.(m?js|cjs|html|css|json)$/.test(name)) yield path;
  }
}

const problems = [];
for (const file of walk(root)) {
  const text = readFileSync(file, 'utf8');
  for (const marker of MARKERS) {
    if (text.includes(marker)) problems.push(`${relative(root, file)} contains ${marker}`);
  }
}

if (problems.length > 0) {
  console.error('Release bundle contains development-only code:');
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log('check-release-bundle: OK, no development-only code in the release bundle.');
