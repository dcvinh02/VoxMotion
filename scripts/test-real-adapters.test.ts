import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SCRIPT = resolve(__dirname, 'test-real-adapters.mjs');

describe('test-real-adapters gating', () => {
  it('refuses to run real API calls without VOXMOTION_REAL_API=1', () => {
    const env = { ...process.env };
    delete env.VOXMOTION_REAL_API;
    const result = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', env });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('VOXMOTION_REAL_API=1');
  });

  it('refuses to run when VOXMOTION_REAL_API is set to 0', () => {
    const result = spawnSync(process.execPath, [SCRIPT], {
      encoding: 'utf8',
      env: { ...process.env, VOXMOTION_REAL_API: '0' },
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('VOXMOTION_REAL_API=1');
  });
});
