import { TEXT_STYLES } from '../textStyles';
import { describe, it, expect } from 'vitest';
import {
  EditHistory,
  replaceContent,
  keyPose,
  lanes,
  newClip,
  poseAt,
  sliceClip,
  snapFrame,
} from './timelineEdit';
import { TRACK_KINDS, TrackSchema } from './schema';

describe('timeline editing', () => {
  it('splits trimmed audio at the corresponding sample time and subtitles at the word boundary', () => {
    const clip = newClip('subtitles', 9, 60);
    clip.props = {
      trim: 0.25,
      subtitles: {
        words: [
          { text: 'Xin', startMs: 0, endMs: 800 },
          { text: 'chào', startMs: 950, endMs: 1800 },
        ],
      },
    };
    const a = sliceClip(clip, 0, 30, 30),
      b = sliceClip(clip, 30, 60, 30);
    expect([a.start, b.start, a.duration, b.duration]).toEqual([9, 39, 30, 30]);
    expect(b.props.trim).toBe(1.25);
    expect(b.props.subtitles).toEqual({ words: [{ text: 'chào', startMs: 0, endMs: 800 }] });
    expect(clip.duration).toBe(60);
  });
  it('interpolates all five transform channels and preserves pose at a split', () => {
    const clip = newClip('visual', 3, 60);
    keyPose(clip, 20, { x: 0.8, y: 0.2, scale: 2, rotation: 40, opacity: 0 });
    expect(poseAt(clip, 10)).toMatchObject({
      x: 0.65,
      y: 0.35,
      scale: 1.5,
      rotation: 20,
      opacity: 0.5,
    });
    const b = sliceClip(clip, 10, 60, 30);
    expect(poseAt(b, 0)).toEqual(poseAt(clip, 10));
    keyPose(b, 0, { x: 0.1 });
    keyPose(b, 0, { x: 0.4 });
    expect(b.keyframes.filter((k) => k.frame === 0 && k.param === 'x')).toHaveLength(1);
  });
  it('snaps only within tolerance, including exact hits', () => {
    expect(snapFrame(30, [32, 30, 31], 3)).toBe(30);
    expect(snapFrame(17, [2, 19, 29], 3)).toBe(19);
    expect(snapFrame(33, [0, 28], 3)).toBe(33);
  });
  it('maintains session history and drops the redo branch after a new edit', () => {
    const h = new EditHistory(0);
    for (let i = 1; i <= 1500; i++) h.push(i);
    for (let i = 0; i < 1500; i++) h.undo();
    expect(h.current).toBe(0);
    h.redo();
    expect(h.current).toBe(1);
    h.push(3);
    expect(h.canRedo).toBe(false);
  });
  it.each(['visual', 'text', 'music', 'sfx', 'ambience'] as const)(
    'replaces %s media and undoes without changing timing or motion',
    (kind) => {
      const c = newClip(kind, 42, 125);
      c.effects = [{ name: 'popIn', params: {} }];
      keyPose(c, 8, { rotation: 14 });
      c.props.text = 'Vox';
      const h = new EditHistory(c),
        next = structuredClone(c);
      replaceContent(
        next,
        kind === 'text'
          ? undefined
          : {
              id: 'new',
              type: kind === 'visual' ? 'image' : 'audio',
              file: 'assets/new',
              name: '',
              license: '',
              source: '',
            },
        kind === 'text' ? TEXT_STYLES[0] : undefined,
      );
      h.push(next);
      expect(h.current).toMatchObject({
        start: 42,
        duration: 125,
        effects: c.effects,
        keyframes: c.keyframes,
        transform: c.transform,
      });
      if (kind === 'text')
        expect(h.current.props).toMatchObject({ text: 'Vox', textStyle: TEXT_STYLES[0] });
      else expect(h.current.assetRef).toBe('new');
      h.undo();
      expect(h.current).toEqual(c);
    },
  );
  it('processes a 5 minute / 300 clip edit within 100 ms', () => {
    const clips = Array.from({ length: 300 }, (_, i) => newClip('visual', i * 30, 30));
    const cut = {
      fps: 30,
      durationInFrames: 9000,
      tracks: [TrackSchema.parse({ id: 'images', kind: 'visual', clips })],
    };
    const start = performance.now();
    const h = new EditHistory(lanes(cut));
    const next = structuredClone(h.current);
    next.tracks.find((t) => t.kind === 'visual')!.clips[125]!.start += 1;
    h.push(next);
    h.undo();
    h.redo();
    expect(h.current.tracks.map((t) => t.kind)).toEqual([...TRACK_KINDS]);
    expect(performance.now() - start).toBeLessThan(100);
  });

  it('sets bgAssetRef on multi-layer scenes without converting to photo template, while preserving legacy template replacement', () => {
    const bgAsset = {
      id: 'library-42',
      type: 'image' as const,
      file: 'assets/library-42.png',
      name: 'Paper Cream',
      license: '',
      source: '',
    };
    const multiLayerScene = newClip('scenes', 0, 90);
    replaceContent(multiLayerScene, bgAsset);
    expect(multiLayerScene.props.bgAssetRef).toBe('library-42');
    expect(multiLayerScene.props.staticBackdrop).toBe(true);
    expect(multiLayerScene.props.template).toBeUndefined();

    const templateScene = newClip('scenes', 0, 90);
    templateScene.props.template = { id: 'list', title: 'Legacy' };
    replaceContent(templateScene, bgAsset);
    expect((templateScene.props.template as { id: string }).id).toBe('photo');
    expect(templateScene.assetRef).toBe('library-42');
  });
});
