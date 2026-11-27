import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(__dirname, '..');
const MODULES = ['core', 'providers', 'render', 'timeline', 'library', 'audio', 'ui', 'logging'];

function hasTest(dir: string): boolean {
  return readdirSync(dir, { withFileTypes: true }).some((entry) =>
    entry.isDirectory() ? hasTest(join(dir, entry.name)) : /\.test\.tsx?$/.test(entry.name),
  );
}

describe('module layout', () => {
  it.each(MODULES)('module "%s" exists, has an entry point and its own tests', (name) => {
    const dir = join(SRC, name);
    expect(existsSync(join(dir, 'index.ts'))).toBe(true);
    expect(hasTest(dir)).toBe(true);
  });
});
