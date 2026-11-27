import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '@core/errors';
import type { MoveProgress } from '@core/dataLayout';
import { ensureDataLayout } from './dataDir';
import { moveDataDirectory } from './dataMove';

let root: string;
let src: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'voxmotion-move-'));
  src = join(root, 'old', 'VoxMotion');
  ensureDataLayout(src);
  // Some realistic content: projects, binary assets, hidden files, unicode names, empty folders.
  mkdirSync(join(src, 'projects', 'lich-su-xe-dap'), { recursive: true });
  writeFileSync(
    join(src, 'projects', 'lich-su-xe-dap', 'project.json'),
    JSON.stringify({ title: 'Lịch sử xe đạp' }),
  );
  writeFileSync(join(src, 'library', 'images', 'nhà_cửa.svg'), '<svg/>');
  writeFileSync(join(src, 'library', 'audio', 'music', 'calm.bin'), Buffer.alloc(300_000, 7));
  writeFileSync(join(src, '.hidden'), 'h');
  mkdirSync(join(src, 'imports', 'empty-pack'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** path → sha256 of every file under dir. */
function snapshot(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else
        out.set(relative(dir, full), createHash('sha256').update(readFileSync(full)).digest('hex'));
    }
  };
  walk(dir);
  return out;
}

describe('moveDataDirectory', () => {
  it('moves every file intact, reports progress, then removes the old folder', async () => {
    const before = snapshot(src);
    const dst = join(root, 'new', 'VoxMotion');
    const progress: MoveProgress[] = [];
    const result = await moveDataDirectory(src, dst, { onProgress: (p) => progress.push(p) });

    expect(snapshot(dst)).toEqual(before);
    expect(existsSync(join(dst, 'imports', 'empty-pack'))).toBe(true);
    expect(existsSync(src)).toBe(false);
    expect(result.files).toBe(before.size);
    const copies = progress.filter((p) => p.phase === 'copy');
    expect(copies.length).toBeGreaterThan(0);
    expect(progress.map((p) => p.phase)).toEqual(
      expect.arrayContaining(['scan', 'copy', 'verify', 'cleanup']),
    );
    for (let i = 1; i < progress.length; i++) {
      expect(progress[i]!.copiedBytes).toBeGreaterThanOrEqual(progress[i - 1]!.copiedBytes);
    }
    expect(progress.at(-1)).toMatchObject({ copiedFiles: before.size, totalFiles: before.size });
  });

  it('accepts an existing empty folder as the target', async () => {
    const dst = join(root, 'empty');
    mkdirSync(dst);
    writeFileSync(join(dst, '.DS_Store'), '');
    const before = snapshot(src);
    await moveDataDirectory(src, dst);
    const after = snapshot(dst);
    after.delete('.DS_Store');
    expect(after).toEqual(before);
  });

  it('cancelling keeps the old folder untouched and removes the partial copy', async () => {
    const before = snapshot(src);
    const dst = join(root, 'new', 'VoxMotion');
    const controller = new AbortController();
    const move = moveDataDirectory(src, dst, {
      signal: controller.signal,
      onProgress: (p) => {
        if (p.phase === 'copy' && p.copiedFiles >= 2) controller.abort();
      },
    });
    await expect(move).rejects.toMatchObject({ kind: 'cancelled' });
    expect(snapshot(src)).toEqual(before);
    expect(existsSync(dst)).toBe(false);
  });

  it('refuses a target that is not empty, without touching anything', async () => {
    const dst = join(root, 'busy');
    mkdirSync(dst);
    writeFileSync(join(dst, 'mine.txt'), 'user file');
    const before = snapshot(src);
    await expect(moveDataDirectory(src, dst)).rejects.toMatchObject({ kind: 'locationNotUsable' });
    expect(snapshot(src)).toEqual(before);
    expect(readFileSync(join(dst, 'mine.txt'), 'utf8')).toBe('user file');
  });

  it('refuses targets inside the data folder or containing it', async () => {
    await expect(moveDataDirectory(src, join(src, 'projects', 'x'))).rejects.toBeInstanceOf(
      AppError,
    );
    await expect(moveDataDirectory(src, join(root, 'old'))).rejects.toMatchObject({
      kind: 'locationNotUsable',
    });
    expect(existsSync(join(src, 'settings.json'))).toBe(true);
  });

  it('refuses when there is not enough free space', async () => {
    const before = snapshot(src);
    const dst = join(root, 'small-disk');
    await expect(moveDataDirectory(src, dst, { freeBytes: () => 1000 })).rejects.toMatchObject({
      kind: 'diskFull',
    });
    expect(snapshot(src)).toEqual(before);
    expect(existsSync(dst)).toBe(false);
  });

  it('never moves a folder that is not VoxMotion data', async () => {
    const foreign = join(root, 'foreign');
    mkdirSync(foreign);
    writeFileSync(join(foreign, 'a.txt'), 'a');
    await expect(moveDataDirectory(foreign, join(root, 'x'))).rejects.toMatchObject({
      kind: 'locationNotUsable',
    });
    expect(existsSync(join(foreign, 'a.txt'))).toBe(true);
  });
});
