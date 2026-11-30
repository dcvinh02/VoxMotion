import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  applySettingsPatch,
  normalizeSettings,
  normalizeTtsPriority,
} from '../core/settings';
import { VIENEU_SIZE_MB, VIENEU_VOICES } from '../core/speech/vieneu';
import { estimateProportionalWords, vieneuStatus } from './vieneuTts';

describe('VieNeu-TTS & TTS Priority', () => {
  const dirs: string[] = [];
  afterEach(() => {
    while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  });

  it('reports not installed by default on a fresh data directory', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vox-vieneu-'));
    dirs.push(dir);
    const status = vieneuStatus(dir);
    expect(status.installed).toBe(false);
    expect(status.installing).toBe(false);
    expect(status.sizeMb).toBe(VIENEU_SIZE_MB);
    expect(status.voices).toEqual(VIENEU_VOICES);
  });

  it('estimates monotonic proportional word timings across the full audio duration', () => {
    const words = estimateProportionalWords('Ánh sáng xanh tán xạ mạnh', 3000);
    expect(words.map((w) => w.text)).toEqual(['Ánh', 'sáng', 'xanh', 'tán', 'xạ', 'mạnh']);
    expect(words[0]!.startMs).toBe(0);
    expect(words.at(-1)!.endMs).toBe(3000);
    for (let i = 1; i < words.length; i++) {
      expect(words[i]!.startMs).toBeGreaterThanOrEqual(words[i - 1]!.startMs);
      expect(words[i]!.endMs).toBeGreaterThan(words[i]!.startMs);
    }
  });

  it('normalizes and patches ttsPriority while keeping all sources in order', () => {
    expect(normalizeSettings({}).ttsPriority).toEqual(['cloud', 'vieneu', 'local']);
    expect(normalizeTtsPriority(['vieneu', 'cloud', 'vieneu', 'unknown'])).toEqual([
      'vieneu',
      'cloud',
      'local',
    ]);
    const patched = applySettingsPatch(DEFAULT_SETTINGS, {
      ttsPriority: ['vieneu', 'local', 'cloud'],
    });
    expect(patched.ttsPriority).toEqual(['vieneu', 'local', 'cloud']);
  });
});
