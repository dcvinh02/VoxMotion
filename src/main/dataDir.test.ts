import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DATA_DIRECTORIES, DATA_FILES } from '@core/dataLayout';
import { DEFAULT_SETTINGS } from '@core/settings';
import { DataLocation, ensureDataLayout, isDataFolder, verifyDataLayout } from './dataDir';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'voxmotion-data-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function tree(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      out.push(
        relative(dir, full).split('\\').join('/') + (statSync(full).isDirectory() ? '/' : ''),
      );
      if (statSync(full).isDirectory()) walk(full);
    }
  };
  walk(dir);
  return out.sort();
}

describe('data folder layout (SPEC 4)', () => {
  it('creates exactly the SPEC structure on first start', () => {
    const dataDir = join(root, 'VoxMotion');
    const report = ensureDataLayout(dataDir);
    expect(report.missing).toEqual([]);
    expect(tree(dataDir)).toEqual(
      [
        'cache/',
        'demo-projects/',
        'imports/',
        'library/',
        'library/audio/',
        'library/audio/ambience/',
        'library/audio/music/',
        'library/audio/sfx/',
        'library/audio/voice/',
        'library/fonts/',
        'library/images/',
        'library/library.db',
        'library/maps/',
        'library/text-styles/',
        'library/thumbnails/',
        'logs/',
        'projects/',
        'settings.json',
        '.voxmotion-data.json',
      ].sort(),
    );
    expect(JSON.parse(readFileSync(join(dataDir, 'settings.json'), 'utf8'))).toEqual(
      DEFAULT_SETTINGS,
    );
    expect(isDataFolder(dataDir)).toBe(true);
    expect(DATA_DIRECTORIES.length).toBe(16);
  });

  it('is safe to run again and repairs missing parts without touching data', () => {
    const dataDir = join(root, 'data');
    ensureDataLayout(dataDir);
    rmSync(join(dataDir, 'library/audio/sfx'), { recursive: true });
    rmSync(join(dataDir, 'cache'), { recursive: true });
    expect(verifyDataLayout(dataDir)).toEqual(['library/audio/sfx', 'cache']);
    const settingsBefore = readFileSync(join(dataDir, DATA_FILES.settings), 'utf8');
    const report = ensureDataLayout(dataDir);
    expect(report.created.sort()).toEqual(['cache', 'library/audio/sfx']);
    expect(report.missing).toEqual([]);
    expect(readFileSync(join(dataDir, DATA_FILES.settings), 'utf8')).toBe(settingsBefore);
  });

  it('recognises only VoxMotion data folders', () => {
    expect(isDataFolder(root)).toBe(false);
  });
});

describe('DataLocation', () => {
  it('uses the default until a location is saved, and remembers it', () => {
    const profile = join(root, 'profile');
    const location = new DataLocation(profile, join(root, 'default'));
    expect(location.get()).toBe(join(root, 'default'));
    location.set(join(root, 'elsewhere'));
    expect(new DataLocation(profile, join(root, 'default')).get()).toBe(join(root, 'elsewhere'));
    expect(existsSync(location.file)).toBe(true);
  });
});
