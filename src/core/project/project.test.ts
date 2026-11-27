import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { VIDEO_FORMATS, VIDEO_FORMAT_IDS } from './formats';
import { createDemoProject, DEMO_SECONDS } from './demo';
import { migrateProject, parseProject } from './migrate';
import { PROJECT_SCHEMA_VERSION, TRACK_KINDS } from './schema';

describe('project schema', () => {
  it.each(VIDEO_FORMAT_IDS)('builds a valid 10 s, 3-scene demo in %s', (format) => {
    const project = createDemoProject(format, new Date('2026-11-27T00:00:00Z'));
    expect(project.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
    expect(project.timeline.durationInFrames).toBe(DEMO_SECONDS * project.timeline.fps);
    const scenes = project.timeline.tracks.find((t) => t.kind === 'scenes')!;
    expect(scenes.clips).toHaveLength(3);
    expect(scenes.clips.reduce((sum, c) => sum + c.duration, 0)).toBe(
      project.timeline.durationInFrames,
    );
    expect(project.settings.format).toBe(format);
    expect(VIDEO_FORMATS[format].width).toBeGreaterThan(0);
  });

  it('fills defaults for clips', () => {
    const clip = createDemoProject('16:9').timeline.tracks[3]!.clips[0]!;
    expect(clip).toMatchObject({ locked: false, hidden: false, keyframes: [], effects: [] });
    expect(clip.transform).toEqual({ x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 });
  });

  it('knows all SPEC 3 track kinds', () => {
    expect(TRACK_KINDS).toEqual([
      'scenes',
      'visual',
      'text',
      'subtitles',
      'voice',
      'music',
      'sfx',
      'ambience',
    ]);
  });

  it('round-trips through JSON', () => {
    const project = createDemoProject('9:16');
    expect(parseProject(JSON.parse(JSON.stringify(project)))).toEqual(project);
  });

  it('rejects broken projects with readable reasons', () => {
    const project = createDemoProject('1:1');
    expect(() => parseProject({ ...project, settings: { format: '3:2' } })).toThrow(
      /settings\.format/,
    );
    const badClip = structuredClone(project);
    badClip.timeline.tracks[0]!.clips[0]!.duration = 10_000;
    expect(() => parseProject(badClip)).toThrow(/ends after the video/);
    const missingAsset = structuredClone(project);
    missingAsset.assets = [];
    expect(() => parseProject(missingAsset)).toThrow(/missing asset music/);
    const escaping = structuredClone(project);
    escaping.assets[0]!.file = '../../secret.wav';
    expect(() => parseProject(escaping)).toThrow(AppError);
  });
});

describe('migrateProject', () => {
  it('upgrades a version 0 file (length in seconds)', () => {
    const current = createDemoProject('16:9');
    const { schemaVersion: _v, ...rest } = structuredClone(current);
    const { durationInFrames: _d, ...timeline } = rest.timeline;
    const v0 = { ...rest, timeline: { ...timeline, durationSec: 10 } };
    expect(migrateProject(v0)).toEqual(current);
  });

  it('leaves current files as they are', () => {
    const current = createDemoProject('4:5');
    expect(migrateProject(JSON.parse(JSON.stringify(current)))).toEqual(current);
  });

  it('refuses files from a newer version and non-objects', () => {
    const current = createDemoProject('4:5');
    expect(() => migrateProject({ ...current, schemaVersion: PROJECT_SCHEMA_VERSION + 1 })).toThrow(
      /newer/,
    );
    expect(() => migrateProject('nope')).toThrow(AppError);
  });
});
