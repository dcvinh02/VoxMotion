import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEV_ONLY_MARKER } from '../src/ui/dev/marker';

const SCRIPT = resolve(__dirname, 'check-release-bundle.mjs');
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'voxmotion-bundle-'));
  mkdirSync(join(dir, 'renderer/assets'), { recursive: true });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const run = () => spawnSync(process.execPath, [SCRIPT, dir], { encoding: 'utf8' });

describe('check-release-bundle', () => {
  it('passes a clean bundle', () => {
    writeFileSync(join(dir, 'renderer/assets/index.js'), 'console.log("app")');
    expect(run().status).toBe(0);
  });

  it('fails when development-only code is bundled', () => {
    writeFileSync(join(dir, 'renderer/assets/index.js'), `const x = "${DEV_ONLY_MARKER}";`);
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.js');
  });
});
