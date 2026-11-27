import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDemoProject } from '@core/project/demo';
import { startAssetServer } from './assetServer';
import { checkDiskSpace, estimateRenderBytes, partialPathFor } from './renderProject';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'voxmotion-render-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets', 'nhạc nền.wav'), Buffer.from('RIFF0123456789'));
  writeFileSync(join(dir, 'secret.txt'), 'top secret');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('asset server', () => {
  it('serves project files over loopback behind a token, with ranges', async () => {
    const server = await startAssetServer(join(dir, 'assets'));
    try {
      expect(server.baseUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{32}\/$/);
      const url = `${server.baseUrl}${encodeURIComponent('nhạc nền.wav')}`;
      const full = await fetch(url);
      expect(full.status).toBe(200);
      expect(full.headers.get('content-type')).toBe('audio/wav');
      expect(await full.text()).toBe('RIFF0123456789');
      const part = await fetch(url, { headers: { Range: 'bytes=4-7' } });
      expect(part.status).toBe(206);
      expect(await part.text()).toBe('0123');
    } finally {
      await server.close();
    }
  });

  it('refuses requests without the token or outside the folder', async () => {
    const server = await startAssetServer(join(dir, 'assets'));
    try {
      const origin = new URL(server.baseUrl).origin;
      expect((await fetch(`${origin}/nhạc nền.wav`)).status).toBe(404);
      expect((await fetch(`${server.baseUrl}..%2Fsecret.txt`)).status).toBe(403);
      expect((await fetch(`${server.baseUrl}missing.wav`)).status).toBe(404);
    } finally {
      await server.close();
    }
  });
});

describe('render preparation', () => {
  it('checks free disk space before rendering', () => {
    const project = createDemoProject('16:9');
    const need = estimateRenderBytes(project);
    expect(need).toBeGreaterThan(10 * 1024 * 1024);
    expect(() => checkDiskSpace(project, dir, need - 1)).toThrow(
      expect.objectContaining({ kind: 'diskFull' }),
    );
    expect(() => checkDiskSpace(project, dir, need)).not.toThrow();
  });

  it('writes to a hidden temporary file next to the output', () => {
    const output = join('p', 'exports', 'video-16x9.mp4');
    expect(partialPathFor(output)).toBe(join('p', 'exports', '.video-16x9.rendering.mp4'));
  });
});
