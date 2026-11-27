import { describe, expect, it } from 'vitest';
import { applySettingsPatch, DEFAULT_SETTINGS, normalizeSettings } from '../settings';
import { VIDEO_FORMAT_IDS, VIDEO_FORMATS } from './formats';
import { createDemoProject } from './demo';
import { migrateProject, parseProject } from './migrate';
import {
  DEFAULT_SCENE_SUGGESTIONS,
  SCENE_PLATFORMS,
  SCENE_VARIANTS,
  sceneRegions,
  sceneSuggestionSchema,
  sceneTemplateMediaRef,
  sceneTemplateSchema,
} from './sceneTemplates';

describe('scene template data', () => {
  it('fits separate regions within the export safe area for every format and platform preset', () => {
    for (const format of VIDEO_FORMAT_IDS) {
      for (const platform of SCENE_PLATFORMS) {
        for (const variant of SCENE_VARIANTS) {
          const { safe, heading, content } = sceneRegions(format, variant, platform);
          expect(safe.x).toBeGreaterThan(0);
          expect(safe.y).toBeGreaterThan(0);
          expect(safe.x + safe.w).toBeLessThan(VIDEO_FORMATS[format].width);
          expect(safe.y + safe.h).toBeLessThan(VIDEO_FORMATS[format].height);
          for (const rect of [heading, content]) {
            expect(rect.x).toBeGreaterThanOrEqual(safe.x);
            expect(rect.y).toBeGreaterThanOrEqual(safe.y);
            expect(rect.w).toBeGreaterThan(0);
            expect(rect.h).toBeGreaterThan(0);
            expect(rect.x + rect.w).toBeLessThanOrEqual(safe.x + safe.w + 1e-8);
            expect(rect.y + rect.h).toBeLessThanOrEqual(safe.y + safe.h + 1e-8);
          }
          const intersects =
            heading.x < content.x + content.w &&
            content.x < heading.x + heading.w &&
            heading.y < content.y + content.h &&
            content.y < heading.y + heading.h;
          expect(intersects).toBe(false);
        }
      }
    }
  });

  it('round-trips a scene template and opens legacy scenes without template data', () => {
    const project = createDemoProject('9:16');
    const clip = project.timeline.tracks.find((track) => track.kind === 'scenes')!.clips[0]!;
    expect(clip.props.template).toMatchObject({ id: 'hook' });
    expect(migrateProject(JSON.parse(JSON.stringify(project)))).toEqual(project);
    delete clip.props.template;
    expect(parseProject(project).timeline.tracks[0]?.clips[0]?.props.template).toBeUndefined();
    clip.props.template = { id: 'unknown' };
    expect(() => parseProject(project)).toThrow(/invalid scene template/);
  });

  it('uses a map asset only when the approval reference matches the scene asset', () => {
    const approved = sceneTemplateSchema.parse({
      id: 'map',
      approvedMapRef: 'reviewed',
      pins: [{ x: 0.5, y: 0.2 }],
    });
    expect(sceneTemplateMediaRef(approved, 'reviewed')).toBe('reviewed');
    expect(sceneTemplateMediaRef(approved, 'other')).toBeNull();
    expect(sceneTemplateMediaRef(sceneTemplateSchema.parse({ id: 'map' }), 'reviewed')).toBeNull();
    expect(sceneTemplateSchema.safeParse({ id: 'map', pins: [{ x: 2, y: 0.2 }] }).success).toBe(
      false,
    );
  });

  it('validates and persists data-only suggestion packs, including removing every pack', () => {
    expect(sceneSuggestionSchema.safeParse(DEFAULT_SCENE_SUGGESTIONS).success).toBe(true);
    const pack = { id: 'mine', label: { vi: 'Bộ riêng', en: 'Mine' }, templates: ['quote'] };
    const initialized = applySettingsPatch(DEFAULT_SETTINGS, { sceneSuggestions: [pack] });
    expect(normalizeSettings(JSON.parse(JSON.stringify(initialized))).sceneSuggestions).toEqual([
      pack,
    ]);
    expect(applySettingsPatch(initialized, { sceneSuggestions: [pack, pack] })).toEqual(
      initialized,
    );
    expect(applySettingsPatch(initialized, { sceneSuggestions: [] }).sceneSuggestions).toEqual([]);
  });
});
