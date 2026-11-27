import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@core/settings';
import { SETTINGS_FILE, SettingsStore } from './settings-store';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'voxmotion-settings-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('SettingsStore', () => {
  it('starts with defaults when there is no file', () => {
    expect(new SettingsStore(dir).get()).toEqual(DEFAULT_SETTINGS);
  });

  it('persists updates across instances', () => {
    new SettingsStore(dir).update({ language: 'en', theme: 'dark' });
    expect(new SettingsStore(dir).get()).toEqual({
      ...DEFAULT_SETTINGS,
      language: 'en',
      theme: 'dark',
      showLogTab: false,
    });
    expect(JSON.parse(readFileSync(join(dir, SETTINGS_FILE), 'utf8')).theme).toBe('dark');
  });

  it('recovers from a corrupted file', () => {
    writeFileSync(join(dir, SETTINGS_FILE), '{ not json');
    expect(new SettingsStore(dir).get()).toEqual(DEFAULT_SETTINGS);
  });
});
