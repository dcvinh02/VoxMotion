import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createDemoProject } from '@core/project/demo';
import { finishSubtitledExport } from './finishSubtitledExport';

it('publishes both sidecars with the video, restores them on failed replacement, and removes stale sidecars', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vox-subtitles-'));
  try {
    const previous = createDemoProject('1:1');
    const video = join(dir, 'video.mp4');
    const partial = join(dir, 'partial.mp4');
    const srt = join(dir, 'video.srt');
    const vtt = join(dir, 'video.vtt');
    writeFileSync(partial, 'completed-video');
    finishSubtitledExport(partial, video, previous);
    const original = readFileSync(srt, 'utf8');
    expect(original).toContain('5 tỷ');
    expect(readFileSync(vtt, 'utf8')).toMatch(/^WEBVTT/u);
    previous.timeline.tracks.find(({ kind }) => kind === 'subtitles')!.muted = true;
    expect(() => finishSubtitledExport(partial, video, previous)).toThrow();
    expect(readFileSync(srt, 'utf8')).toBe(original);
    expect(readFileSync(video, 'utf8')).toBe('completed-video');
    writeFileSync(partial, 'replacement');
    finishSubtitledExport(partial, video, previous);
    expect(readdirSync(dir)).toEqual(['video.mp4']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
