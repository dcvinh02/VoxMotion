import { describe, expect, it } from 'vitest';
import { createDemoProject } from '@core/project/demo';
import { VIDEO_FORMAT_IDS, type VideoFormat } from '@core/project/formats';
import { AssetSchema, ClipSchema, TrackSchema, type Project } from '@core/project/schema';
import { SCENE_TEMPLATE_IDS } from '@core/project/sceneTemplates';
import { TEXT_STYLES } from '@core/textStyles';
import { applyQaFix, type QaCode } from '@core/project/qa';
import { scanProjectQa, type QaAsset, type QaAudio } from './projectQa';

function fixture(format: VideoFormat = '9:16', index = 0) {
  const project = createDemoProject(format, new Date('2026-01-01'), 'test-' + index);
  project.script.promptVersion = 'script-v1';
  project.meta.language = index % 2 === 0 ? 'vi' : 'en';
  project.script.scenes = [
    {
      id: 'opening',
      title: 'Hàng cây',
      narration: 'Cây xanh giúp đường phố mát hơn.',
      sourceIds: [],
    },
  ];
  const scene = ClipSchema.parse({ id: 'opening', track: 'scenes', start: 0, duration: 150 });
  const title = ClipSchema.parse({
    id: 'title',
    track: 'text',
    start: 0,
    duration: 150,
    props: {
      text: index % 2 ? 'Street trees' : 'Hàng cây',
      textStyle: TEXT_STYLES[index % TEXT_STYLES.length]!,
    },
  });
  const music = ClipSchema.parse({
    id: 'music',
    track: 'music',
    start: 0,
    duration: 150,
    assetRef: 'music-media',
    props: { fadeOut: 0.25 },
  });
  project.timeline = {
    fps: 30,
    durationInFrames: 150,
    tracks: [scene, title, music].map((clip) =>
      TrackSchema.parse({ id: clip.track, kind: clip.track, clips: [clip] }),
    ),
  };
  project.assets = [
    AssetSchema.parse({ id: 'music-media', type: 'audio', file: 'music.wav', license: 'CC0' }),
  ];
  return {
    project,
    scene: project.timeline.tracks[0]!.clips[0]!,
    title: project.timeline.tracks[1]!.clips[0]!,
  };
}
function addImage(project: Project, id = 'image', license = 'CC0') {
  project.assets.push(AssetSchema.parse({ id, type: 'image', file: 'image.png', license }));
  project.timeline.tracks.push(
    TrackSchema.parse({
      id,
      kind: 'visual',
      clips: [{ id, track: 'visual', start: 12, duration: 100, assetRef: id }],
    }),
  );
}

describe('pre-export QA', () => {
  it.each(Array.from({ length: 20 }, (_, i) => i))('leaves correct project %i clear', (i) => {
    const { project, scene } = fixture(VIDEO_FORMAT_IDS[i % 4], i);
    if (i % 2 === 0) {
      const template = SCENE_TEMPLATE_IDS[i % SCENE_TEMPLATE_IDS.length]!;
      scene.props.template = {
        id: template,
        title: 'Giấy và hình',
        subtitle: 'Chuyển động nhẹ',
        value: 'Nét cắt',
        variant: ['feature', 'stack', 'split'][i % 3],
      };
      if (template === 'photo' || template === 'map') {
        addImage(project);
        scene.assetRef = 'image';
        scene.props.template = { ...(scene.props.template as object), approvedMapRef: 'image' };
      }
    }
    expect(scanProjectQa(project, () => ({}), { silence: [], musicCuts: [] })).toEqual([]);
  });

  const cases: [QaCode, (f: ReturnType<typeof fixture>) => void, QaAsset?, QaAudio?][] = [
    [
      'textOverflow',
      ({ scene }) => {
        scene.props.template = {
          id: 'hook',
          title: Array(90).fill('long important heading').join('\n').slice(0, 2400),
        };
      },
    ],
    [
      'textClipped',
      ({ title }) => {
        title.transform.x = 0.01;
      },
    ],
    [
      'textOverlap',
      ({ project, title }) => {
        project.timeline.tracks[1]!.clips.push({ ...title, id: 'covering' });
      },
    ],
    [
      'safeArea',
      ({ title }) => {
        title.props.textStyle = undefined;
        title.transform.y = 0.08;
      },
    ],
    ['brokenImage', ({ project }) => addImage(project), { problem: 'brokenImage' }],
    [
      'missingAsset',
      ({ project }) => {
        addImage(project);
        project.assets.pop();
      },
    ],
    ['unreviewedAsset', ({ project }) => addImage(project), { review: 'pending' }],
    [
      'fontGlyphs',
      ({ project, title }) => {
        title.assetRef = 'custom';
        project.assets.push(
          AssetSchema.parse({ id: 'custom', type: 'font', file: 'font.ttf', license: 'OFL' }),
        );
      },
      { missingGlyphs: ['à'] },
    ],
    [
      'shortScene',
      ({ scene }) => {
        scene.duration = 30;
      },
    ],
    [
      'longScene',
      ({ project, scene }) => {
        scene.duration = 360;
        project.timeline.durationInFrames = 360;
      },
    ],
    ['silence', () => {}, {}, { silence: [75] }],
    ['musicCut', () => {}, {}, { musicCuts: [{ clipId: 'music', frame: 149 }] }],
    ['loudness', () => {}, {}, { loudness: '-35 LUFS' }],
    [
      'unsupportedClaims',
      ({ project }) => {
        project.script.scenes[0]!.narration = 'Tăng 45% trong một năm.';
      },
    ],
    [
      'spelling',
      ({ title }) => {
        title.props.text = 'Xữ lý âm thanh';
      },
    ],
    ['license', ({ project }) => addImage(project, 'unknown-license', '')],
  ];

  it.each(cases)('flags %s in its project fixture', (code, mutate, asset, audio) => {
    const f = fixture();
    mutate(f);
    const issues = scanProjectQa(
      f.project,
      (item) => (item.type === 'audio' ? {} : (asset ?? {})),
      audio,
    );
    expect(issues.find((issue) => issue.code === code)).toBeDefined();
  });

  it('applies the built-in subtitle font without altering its words', () => {
    const { project } = fixture();
    const words = [{ text: 'Đường phố', startMs: 0, endMs: 500 }];
    const track = TrackSchema.parse({
      id: 'subtitles',
      kind: 'subtitles',
      clips: [
        {
          id: 'captions',
          track: 'subtitles',
          start: 0,
          duration: 150,
          assetRef: 'custom',
          props: { subtitles: { font: 'a'.repeat(32), words } },
        },
      ],
    });
    project.timeline.tracks.push(track);
    applyQaFix(project, {
      code: 'fontGlyphs',
      level: 'fix',
      frame: 0,
      clipId: 'captions',
      fix: 'fallbackFont',
    });
    expect(track.clips[0]).toMatchObject({
      assetRef: null,
      props: { subtitles: { font: 'be-vietnam-pro', words } },
    });
  });

  it('checks newly added figures in a timeline overlay against the scene sources', () => {
    const f = fixture();
    f.title.props.text = 'Increased by 30%';
    expect(scanProjectQa(f.project, () => ({}))).toContainEqual(
      expect.objectContaining({ code: 'unsupportedClaims', clipId: 'title', detail: '30%' }),
    );
  });

  it('locates the keyframe that clips a title and resets the pose without changing its timing', () => {
    const f = fixture();
    f.title.keyframes = [
      { param: 'x', frame: 0, value: 0.5, easing: 'linear' },
      { param: 'x', frame: 60, value: 0, easing: 'linear' },
    ];
    const issue = scanProjectQa(f.project, () => ({})).find(({ code }) => code === 'textClipped');
    expect(issue).toMatchObject({ frame: 60, clipId: 'title', fix: 'centerText' });
    applyQaFix(f.project, issue!);
    expect(scanProjectQa(f.project, () => ({}))).toEqual([]);
    expect(f.title.duration).toBe(150);
  });
});
