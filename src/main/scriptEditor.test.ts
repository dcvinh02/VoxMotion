import { createHash } from 'node:crypto';
import { clipMotion } from '../core/motion';
import { audioPlan } from '../core/project/audio';
import { migrateProject } from '../core/project/migrate';
import { projectSubtitleClips } from '../core/project/subtitles';
import { normalizeSpeech } from '../core/speech/normalize';
import { ProviderError } from '../providers';
import { runVoiceQueue, sceneAudio, syncVoiceTimeline } from './voicePipeline';
import { estimateSceneSeconds } from '../core/project/scriptEditor';
import { PNG } from 'pngjs';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LibraryStore } from '../library/store';
import type { EditorResult, VoiceChoice } from '../core/project/scriptEditor';
import { editScript, scriptProjects } from './scriptEditor';
import { generateScript, saveScriptDraft } from './scriptDraft';
import { mockAdapters } from './dev/providerMock';

let data: string;
let file: string;
const voice: VoiceChoice = { provider: 'mock', model: 'demo', voice: 'demo-vi', language: 'vi-VN' };
const synthesize = vi.fn(
  async (_provider: string, input: Parameters<typeof mockAdapters.tts.synthesize>[0]) =>
    mockAdapters.tts.synthesize(input),
);
const ai = {
  quoteSpeech: vi.fn(() => 0),
  synthesize,
  quoteScript: () => ({ usd: 0, vnd: 0 }),
  generateFor: (_job: 'script', request: Parameters<typeof mockAdapters.llm.generate>[0]) =>
    mockAdapters.llm.generate(request),
};
function project(result: EditorResult) {
  if (result.kind !== 'project') throw new Error('Expected editor state');
  return result.project;
}
beforeEach(async () => {
  synthesize.mockClear();
  data = mkdtempSync(join(tmpdir(), 'vox-editor-'));
  mkdirSync(join(data, 'library'));
  const store = new LibraryStore(data);
  try {
    const draft = await generateScript(
      {
        topic: 'Trees',
        purpose: 'Explain',
        audience: 'Everyone',
        tone: 'Curious',
        seconds: 10,
        language: 'vi',
        sources: [],
      },
      store,
      ai,
    );
    file = saveScriptDraft(data, store, draft, true).projectFile;
  } finally {
    store.close();
  }
});
afterEach(() => rmSync(data, { recursive: true, force: true }));

it('blocks voice generation before approval and blocks approval with unsupported figures', async () => {
  await expect(
    editScript(data, file, { action: 'voice', voice, approvedUsd: 0 }, ai),
  ).rejects.toThrow('unapproved');
  expect(synthesize).not.toHaveBeenCalled();
  const before = project(await editScript(data, file, { action: 'open' }, ai));
  const scenes = before.scenes.map((scene, i) =>
    i === 0 ? { ...scene, narration: 'Tỷ lệ là 72%.' } : scene,
  );
  const saved = project(await editScript(data, file, { action: 'save', scenes }, ai));
  expect(saved.scenes[0]?.issues).toContain('72%');
  await expect(
    editScript(data, file, { action: 'approve', revision: saved.revision }, ai),
  ).rejects.toThrow('unsupportedClaims');
  expect(synthesize).not.toHaveBeenCalled();
});

it('generates only the changed narration after reapproval, including after reopening', async () => {
  await editScript(data, file, { action: 'approve' }, ai);
  const original = project(
    await editScript(data, file, { action: 'voice', voice, approvedUsd: 0 }, ai),
  );
  expect(original.scenes.every((scene) => scene.voiceReady)).toBe(true);
  expect(synthesize).toHaveBeenCalledTimes(2);
  const scenes = original.scenes.map((scene, i) =>
    i === 1 ? { ...scene, narration: 'Hãy nhìn kĩ bóng cây.' } : scene,
  );
  const edited = project(await editScript(data, file, { action: 'save', scenes }, ai));
  await expect(
    editScript(
      data,
      file,
      { action: 'voice', revision: edited.revision, voice, approvedUsd: 0 },
      ai,
    ),
  ).rejects.toThrow('unapproved');
  expect(edited.scenes.map((scene) => scene.voiceReady)).toEqual([true, false]);
  await editScript(data, file, { action: 'approve', revision: edited.revision }, ai);
  await expect(
    editScript(
      data,
      file,
      { action: 'voice', revision: edited.revision, voice, approvedUsd: 0 },
      ai,
    ),
  ).resolves.toMatchObject({ generated: 1 });
  expect(synthesize).toHaveBeenCalledTimes(3);
  expect(synthesize.mock.calls[2]?.[1].text).toBe('Hãy nhìn kĩ bóng cây.');
  expect(scriptProjects(data)[0]?.file).toBe(file);
  const stored = JSON.parse(readFileSync(file, 'utf8'));
  expect(readFileSync(join(file, '..', stored.script.voices[0].file)).length).toBeGreaterThan(1000);
});

it('archives edits, rewrites only the target scene, and restores an earlier snapshot', async () => {
  const before = project(await editScript(data, file, { action: 'open' }, ai));
  const edited = project(
    await editScript(
      data,
      file,
      { action: 'rewrite', scene: before.scenes[0]?.id, note: 'Make it clearer', approvedUsd: 0 },
      ai,
    ),
  );
  expect(edited.scenes[0]?.narration).not.toBe(before.scenes[0]?.narration);
  expect(edited.scenes[1]?.narration).toBe(before.scenes[1]?.narration);
  expect(edited.versions).toHaveLength(2);
  const restored = project(
    await editScript(
      data,
      file,
      { action: 'restore', revision: edited.revision, version: edited.versions[0]?.id },
      ai,
    ),
  );
  expect(restored.scenes).toEqual(before.scenes);
  expect(restored.versions).toHaveLength(3);
  await expect(
    editScript(
      data,
      file,
      { action: 'restore', revision: edited.revision, version: edited.versions[0]?.id },
      ai,
    ),
  ).rejects.toThrow('staleScript');
});

it('quotes an optional sentence and previews it without approving or saving a scene voice', async () => {
  const sample = 'Một câu nghe thử.';
  await expect(
    editScript(data, file, { action: 'voiceQuote', voice, sample }, ai),
  ).resolves.toMatchObject({ kind: 'quote', characters: [...sample].length });
  await expect(
    editScript(data, file, { action: 'preview', voice, sample, approvedUsd: 0 }, ai),
  ).resolves.toMatchObject({
    kind: 'audio',
    data: expect.stringMatching(/^data:audio\/mpeg;base64,/),
  });
  const state = project(await editScript(data, file, { action: 'open' }, ai));
  expect(state.approved).toBe(false);
  expect(state.scenes.some((scene) => scene.voiceReady)).toBe(false);
});

it('normalizes the exact quoted speech and invalidates only scenes affected by a project dictionary', async () => {
  const app = [{ written: 'phố', spoken: 'thành phố', language: 'vi' as const }];
  const entries = [{ written: 'phố', spoken: 'đường đô thị', language: 'vi' as const }];
  await editScript(data, file, { action: 'approve' }, ai, app);
  await editScript(data, file, { action: 'voice', voice, approvedUsd: 0 }, ai, app);
  const state = project(
    await editScript(data, file, { action: 'pronunciation', entries }, ai, app),
  );
  expect(state.scenes.map((scene) => scene.voiceReady)).toEqual([false, true]);
  expect(state.approved).toBe(true);
  expect(state.pronunciation).toEqual(entries);
  const original = state.scenes[0]!.narration;
  const expected = original.replace('phố', 'đường đô thị');
  await expect(
    editScript(data, file, { action: 'voiceQuote', voice }, ai, app),
  ).resolves.toMatchObject({ characters: [...expected].length });
  await expect(
    editScript(data, file, { action: 'voice', voice, approvedUsd: 0 }, ai, app),
  ).resolves.toMatchObject({ generated: 1 });
  expect(synthesize.mock.calls.at(-1)?.[1].text).toBe(expected);
  const persisted = JSON.parse(readFileSync(file, 'utf8'));
  expect(
    persisted.script.voices.find((row: { sceneId: string }) => row.sceneId === state.scenes[0]?.id),
  ).toMatchObject({
    normalization: {
      original,
      spoken: expected,
      spans: expect.arrayContaining([expect.objectContaining({ changed: true })]),
    },
  });
});

it('keeps a completed scene on quota exhaustion, and retries only the missing scene', async () => {
  await editScript(data, file, { action: 'approve' }, ai);
  const progress = vi.fn();
  synthesize.mockRejectedValueOnce(new ProviderError('quota'));
  const failed = await editScript(data, file, { action: 'voice', voice, approvedUsd: 0 }, ai, [], {
    progress,
  });
  expect(failed).toMatchObject({ generated: 1, voiceError: 'quota' });
  expect(project(failed).scenes.map((scene) => scene.voiceReady)).toEqual([false, true]);
  const persisted = migrateProject(JSON.parse(readFileSync(file, 'utf8')));
  expect(persisted.script.voices).toHaveLength(1);
  expect(audioPlan(persisted).clips.filter((clip) => clip.kind === 'voice')).toHaveLength(1);
  expect(progress.mock.calls.map(([item]) => item.phase)).toEqual([
    'queued',
    'queued',
    'synthesis',
    'synthesis',
    'error',
    'done',
  ]);
  await expect(
    editScript(data, file, { action: 'voice', voice, approvedUsd: 0 }, ai),
  ).resolves.toMatchObject({ generated: 1 });
  expect(synthesize).toHaveBeenCalledTimes(3);
});

it('uses provider timings for subtitles and delays the real scene effect until the word frame', async () => {
  const raw = migrateProject(JSON.parse(readFileSync(file, 'utf8')));
  const scene = raw.script.scenes[0]!;
  const keyword = scene.narration.split(/\s+/u)[2]!;
  scene.draft!.cues = [{ label: keyword, at: 0.1 }];
  scene.draft!.effects = ['popIn'];
  writeFileSync(file, JSON.stringify(raw));
  await editScript(data, file, { action: 'approve' }, ai);
  const align = vi.fn();
  await expect(
    editScript(data, file, { action: 'voice', voice, approvedUsd: 0 }, ai, [], { align }),
  ).resolves.toMatchObject({ generated: 2 });
  expect(align).not.toHaveBeenCalled();
  const updated = migrateProject(JSON.parse(readFileSync(file, 'utf8')));
  const [sceneClip, second] = updated.timeline.tracks.find(({ kind }) => kind === 'scenes')!.clips;
  const timing = updated.script.voices!.find(({ sceneId }) => sceneId === scene.id)!;
  const onset = timing.words![2]!.startMs;
  const frame = Math.round((onset * updated.timeline.fps) / 1000);
  expect(frame).toBeGreaterThan(0);
  expect(sceneClip!.effects).toEqual([{ name: 'popIn', startFrame: frame, params: {} }]);
  expect(clipMotion(sceneClip!, frame - 1).opacity).toBe(0);
  expect(clipMotion(sceneClip!, frame).opacity).toBe(0);
  expect(clipMotion(sceneClip!, frame + 1).opacity).toBeGreaterThan(0);
  expect(second!.start).toBe(Math.ceil((timing.durationMs! * updated.timeline.fps) / 1000));
  expect(projectSubtitleClips(updated)[0]?.subtitle.words[2]?.text).toBe(keyword);
});

it('imports a selected recording without charging or calling a voice provider', async () => {
  const approved = project(await editScript(data, file, { action: 'approve' }, ai));
  const scene = approved.scenes[0]!;
  const spoken = normalizeSpeech(scene.narration, 'vi').spoken;
  const speech = await mockAdapters.tts.synthesize({ ...voice, text: spoken });
  const recording = join(data, 'recording.mp3');
  writeFileSync(recording, speech.audio);
  const align = vi.fn(async () => speech.words!);
  await expect(
    editScript(data, file, { action: 'recording', sceneId: scene.id }, ai, [], {
      align,
      recording,
    }),
  ).resolves.toMatchObject({ generated: 1 });
  expect(align).toHaveBeenCalledTimes(1);
  expect(synthesize).not.toHaveBeenCalled();
  const updated = migrateProject(JSON.parse(readFileSync(file, 'utf8')));
  expect(updated.script.voices?.[0]).toMatchObject({
    recorded: true,
    file: expect.stringMatching(/\.wav$/),
  });
  expect(audioPlan(updated).clips[0]?.asset.source).toBe('recorded');
});

it('aligns a response without timings, shares the cache for equal spoken text and misses on voice changes', async () => {
  const speech = await mockAdapters.tts.synthesize({ ...voice, text: 'five billion dollars' });
  const synth = vi.fn(async () => ({ ...speech, words: undefined }));
  const align = vi.fn(
    async (
      _file: string,
      _lang: string,
      _seconds: number,
      progress: (fraction: number) => void,
    ) => {
      progress(0.5);
      progress(1);
      return [
        { text: 'five', startMs: 137, endMs: 300 },
        { text: 'billion', startMs: 300, endMs: 500 },
        { text: 'dollars', startMs: 500, endMs: 800 },
      ];
    },
  );
  const progress = vi.fn();
  const folder = dirname(file);
  mkdirSync(join(folder, 'assets'), { recursive: true });
  const options = {
    dataDir: data,
    id: 'test',
    folder,
    voice: { ...voice, language: 'en' },
    ai: { synthesize: synth },
    runtime: { align, progress },
  };
  const first = await sceneAudio({ ...options, text: normalizeSpeech('5 billion dollars', 'en') });
  expect(first.words.map(({ text }) => text)).toEqual(['5', 'billion', 'dollars']);
  expect(progress).toHaveBeenCalledWith({ sceneId: 'test', phase: 'download', fraction: 0.5 });
  const second = await sceneAudio({
    ...options,
    text: normalizeSpeech('five billion dollars', 'en'),
  });
  expect(first.file).toBe(second.file);
  expect(second.words[0]).toEqual({ text: 'five', startMs: 137, endMs: 300 });
  expect(synth).toHaveBeenCalledTimes(1);
  expect(align).toHaveBeenCalledTimes(1);
  await sceneAudio({
    ...options,
    voice: { ...options.voice, voice: 'other' },
    text: normalizeSpeech('five billion dollars', 'en'),
  });
  expect(synth).toHaveBeenCalledTimes(2);
  expect(align).toHaveBeenCalledTimes(2);
});

it('limits concurrent scene jobs and stops scheduling after a failure', async () => {
  const active: number[] = [];
  const releases = new Map<number, () => void>();
  const queue = runVoiceQueue([1, 2, 3], async (id) => {
    active.push(id);
    await new Promise<void>((resolve) => releases.set(id, resolve));
    if (id === 1) throw new ProviderError('quota');
  });
  expect(active).toEqual([1, 2]);
  const rejected = expect(queue).rejects.toThrow('quota');
  releases.get(1)!();
  await Promise.resolve();
  releases.get(2)!();
  await rejected;
  expect(active).toEqual([1, 2]);
});

it('upgrades existing B3.4 audio without synthesizing it again', async () => {
  const raw = migrateProject(JSON.parse(readFileSync(file, 'utf8')));
  raw.schemaVersion = 4 as typeof raw.schemaVersion;
  const scene = raw.script.scenes[0]!;
  const text = normalizeSpeech(scene.narration, voice.language);
  const previous = createHash('sha256')
    .update(
      JSON.stringify(
        text.original === text.spoken
          ? [text.original, voice]
          : [text.original, voice, text.spoken],
      ),
    )
    .digest('hex');
  const speech = await mockAdapters.tts.synthesize({ ...voice, text: text.spoken });
  const audio = 'assets/voice-' + previous + '.mp3';
  writeFileSync(join(dirname(file), audio), speech.audio);
  raw.script.voiceChoice = voice;
  raw.script.voices = [
    {
      sceneId: scene.id,
      signature: previous,
      file: audio,
      words: speech.words,
      normalization: text,
    },
  ];
  raw.script.status = 'approved';
  writeFileSync(file, JSON.stringify(raw));
  await expect(
    editScript(data, file, { action: 'voice', voice, approvedUsd: 0 }, ai),
  ).resolves.toMatchObject({ generated: 2 });
  expect(synthesize).toHaveBeenCalledTimes(1);
  const saved = migrateProject(JSON.parse(readFileSync(file, 'utf8')));
  expect(saved.script.voices?.find((row) => row.sceneId === scene.id)?.durationMs).toBeGreaterThan(
    0,
  );
});

it('auto-composes multi-layer visual tracks with cutout detection, text, audio, and complexity bounds', () => {
  const raw = migrateProject(JSON.parse(readFileSync(file, 'utf8')));
  const folder = dirname(file);
  mkdirSync(join(folder, 'assets'), { recursive: true });
  const transparentPng = new PNG({ width: 16, height: 16 });
  for (let i = 0; i < 16 * 16; i++) {
    transparentPng.data[i * 4] = 200;
    transparentPng.data[i * 4 + 1] = 100;
    transparentPng.data[i * 4 + 2] = 50;
    transparentPng.data[i * 4 + 3] = i < 128 ? 0 : 255;
  }
  const opaquePng = new PNG({ width: 16, height: 16 });
  opaquePng.data.fill(255);
  writeFileSync(join(folder, 'assets/bg.png'), PNG.sync.write(opaquePng));
  writeFileSync(join(folder, 'assets/cutout.png'), PNG.sync.write(transparentPng));
  writeFileSync(join(folder, 'assets/arrow.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  writeFileSync(join(folder, 'assets/music.ogg'), 'fake-audio');

  raw.assets.push(
    {
      id: 'library-10',
      type: 'image',
      file: 'assets/bg.png',
      name: 'Nền trời',
      license: '',
      source: '',
    },
    {
      id: 'library-11',
      type: 'image',
      file: 'assets/cutout.png',
      name: 'Mặt trời',
      license: '',
      source: '',
    },
    {
      id: 'library-12',
      type: 'svg',
      file: 'assets/arrow.svg',
      name: 'Mũi tên',
      license: '',
      source: '',
    },
    {
      id: 'library-13',
      type: 'audio',
      file: 'assets/music.ogg',
      name: 'Nhạc nền',
      license: '',
      source: '',
    },
    {
      id: 'library-14',
      type: 'svg',
      file: 'assets/arrow.svg',
      name: 'Dãy núi',
      license: '',
      source: '',
    },
  );
  raw.script.brief = { ...raw.script.brief!, complexity: 'standard' };
  raw.script.scenes[0]!.draft!.requests = [
    { kind: 'visual', category: 'backgrounds', description: 'sky background', tags: ['nền'] },
    { kind: 'visual', category: 'nature', description: 'mountain range', tags: ['núi'] },
    { kind: 'visual', category: 'science', description: 'prism cutout', tags: ['prism'] },
    { kind: 'visual', category: 'symbols', description: 'arrow accent', tags: ['mũi tên'] },
    { kind: 'music', category: '', description: 'gentle music', tags: [] },
  ];
  raw.script.scenes[0]!.draft!.matches = [
    { id: 10, name: 'Nền trời' },
    { id: 14, name: 'Dãy núi' },
    { id: 11, name: 'Mặt trời' },
    { id: 12, name: 'Mũi tên' },
    { id: 13, name: 'Nhạc nền' },
  ];

  syncVoiceTimeline(raw, folder);
  const visualTracks = raw.timeline.tracks.filter((t) => t.kind === 'visual');
  expect(visualTracks.map((t) => t.depth)).toEqual([0, 1, 2, 3]);
  const cutoutClip = visualTracks.find((t) => t.depth === 2)?.clips[0];
  expect(cutoutClip?.props).toMatchObject({ photoStyle: 'cutout', maskAssetRef: 'library-11' });
  expect(raw.timeline.tracks.some((t) => t.kind === 'text' && t.clips.length > 0)).toBe(true);
  expect(raw.timeline.tracks.some((t) => t.kind === 'music' && t.clips.length === 1)).toBe(true);
  expect(estimateSceneSeconds('Một hai ba bốn năm sáu bảy tám chín mười một', 'vi')).toBe(5);
  expect(
    estimateSceneSeconds('One two three four five six seven eight nine ten eleven', 'en'),
  ).toBe(5);
});

it('locks aspect ratio after script creation and supports per-scene asset replace/add/remove', async () => {
  const opened = project(await editScript(data, file, { action: 'open' }, ai));
  expect(opened.format).toBe('9:16');
  await expect(
    editScript(
      data,
      file,
      { action: 'production', revision: opened.revision, format: '16:9', auto: false },
      ai,
    ),
  ).rejects.toThrow('invalid');

  const store = new LibraryStore(data);
  try {
    const category = store.categories().find((c) => c.root === 'images')!;
    mkdirSync(join(data, 'library', category.path), { recursive: true });
    writeFileSync(
      join(data, 'library', category.path, 'lantern.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="#d97706"/></svg>',
    );
    const lanternId = store.upsert([
      {
        kind: 'svg',
        path: `${category.path}/lantern.svg`,
        name: 'Đèn lồng',
        categoryId: category.id,
        tags: ['đèn lồng'],
        source: 'test',
        license: 'CC0',
        review: 'approved',
      },
    ])[0]!;
    const sceneId = opened.scenes[0]!.id;
    const added = project(
      await editScript(
        data,
        file,
        {
          action: 'sceneAsset',
          revision: opened.revision,
          sceneId,
          op: 'add',
          libraryId: lanternId,
        },
        ai,
        [],
        { library: store },
      ),
    );
    const addedCount = added.scenes[0]!.assets!.requests.length;
    expect(added.scenes[0]!.assets!.matches.at(-1)?.id).toBe(lanternId);

    const replaced = project(
      await editScript(
        data,
        file,
        {
          action: 'sceneAsset',
          revision: added.revision,
          sceneId,
          op: 'replace',
          slot: addedCount - 1,
          libraryId: lanternId,
        },
        ai,
        [],
        { library: store },
      ),
    );
    expect(replaced.scenes[0]!.assets!.matches[addedCount - 1]?.id).toBe(lanternId);

    const removed = project(
      await editScript(
        data,
        file,
        {
          action: 'sceneAsset',
          revision: replaced.revision,
          sceneId,
          op: 'remove',
          slot: addedCount - 1,
        },
        ai,
        [],
        { library: store },
      ),
    );
    expect(removed.scenes[0]!.assets!.requests).toHaveLength(addedCount - 1);
  } finally {
    store.close();
  }
});

it('staggers assets strictly on spoken triggers, preserves SVG aspect ratio, and fades out replaced same-zone heroes', () => {
  const raw = migrateProject(JSON.parse(readFileSync(file, 'utf8')));
  const folder = dirname(file);
  mkdirSync(join(folder, 'assets'), { recursive: true });
  writeFileSync(
    join(folder, 'assets/wide.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><rect width="400" height="200"/></svg>',
  );
  writeFileSync(
    join(folder, 'assets/tall.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 200"><rect width="100" height="200"/></svg>',
  );
  raw.assets.push(
    {
      id: 'library-50',
      type: 'svg',
      file: 'assets/wide.svg',
      name: 'Nền rộng',
      license: '',
      source: '',
    },
    {
      id: 'library-51',
      type: 'svg',
      file: 'assets/wide.svg',
      name: 'Chủ thể 1',
      license: '',
      source: '',
    },
    {
      id: 'library-52',
      type: 'svg',
      file: 'assets/tall.svg',
      name: 'Chủ thể 2',
      license: '',
      source: '',
    },
  );
  raw.script.scenes[0]!.narration = 'Mở đầu là bầu trời rồi mặt trời hiện ra cuối cùng';
  raw.script.scenes[0]!.draft!.requests = [
    {
      kind: 'visual',
      category: 'backgrounds',
      description: 'background sky',
      tags: [],
      role: 'background',
      size: 'full',
      zone: 'center',
    },
    {
      kind: 'visual',
      category: 'science',
      description: 'first hero',
      tags: [],
      role: 'hero',
      size: 'large',
      zone: 'center',
      trigger: 'bầu trời',
    },
    {
      kind: 'visual',
      category: 'science',
      description: 'second hero',
      tags: [],
      role: 'hero',
      size: 'medium',
      zone: 'center',
      trigger: 'mặt trời',
    },
  ];
  raw.script.scenes[0]!.draft!.matches = [
    { id: 50, name: 'Nền rộng' },
    { id: 51, name: 'Chủ thể 1' },
    { id: 52, name: 'Chủ thể 2' },
  ];
  raw.script.voices = [
    {
      sceneId: raw.script.scenes[0]!.id,
      signature: 'a'.repeat(64),
      file: 'assets/voice-' + 'a'.repeat(64) + '.mp3',
      durationMs: 6000,
      words: [
        { text: 'Mở', startMs: 0, endMs: 400 },
        { text: 'đầu', startMs: 400, endMs: 800 },
        { text: 'là', startMs: 800, endMs: 1100 },
        { text: 'bầu', startMs: 1200, endMs: 1600 },
        { text: 'trời', startMs: 1600, endMs: 2000 },
        { text: 'rồi', startMs: 2200, endMs: 2600 },
        { text: 'mặt', startMs: 3600, endMs: 4100 },
        { text: 'trời', startMs: 4100, endMs: 4600 },
        { text: 'hiện', startMs: 4700, endMs: 5200 },
        { text: 'ra', startMs: 5200, endMs: 5600 },
        { text: 'cuối', startMs: 5600, endMs: 5800 },
        { text: 'cùng', startMs: 5800, endMs: 6000 },
      ],
    },
  ];
  syncVoiceTimeline(raw, folder);
  const bgClip = raw.timeline.tracks.find((t) => t.id === 'voice-pipeline-visual-bg')!.clips[0]!;
  expect(bgClip.props.cover).toBe(true);
  expect(bgClip.props.aspect).toBe(2);

  const heroClips = raw.timeline.tracks.find((t) => t.id === 'voice-pipeline-visual-hero')!.clips;
  expect(heroClips).toHaveLength(2);
  expect(heroClips[0]!.start).toBe(Math.round((1200 * raw.timeline.fps) / 1000));
  expect(heroClips[1]!.start).toBe(Math.round((3600 * raw.timeline.fps) / 1000));
  expect(heroClips[0]!.props.aspect).toBe(2);
  expect(heroClips[1]!.props.aspect).toBe(0.5);
  expect(heroClips[0]!.props.maxW).toBeGreaterThan(0);
  expect(heroClips[0]!.props.maxH).toBeGreaterThan(0);
  expect(heroClips[0]!.effects.some((e) => e.name === 'fadeOut')).toBe(true);

  const sceneClip = raw.timeline.tracks.find((t) => t.id === 'voice-pipeline-scenes')!.clips[0]!;
  expect(sceneClip.props.staticBackdrop).toBe(true);
  expect(sceneClip.effects).toEqual([]);
  expect(bgClip.props.noAutoMotion).toBe(true);
  expect(bgClip.effects).toEqual([{ name: 'fadeIn', params: { frames: 10 } }]);

  // Solo foreground hero with size="full" and a late trigger must stay well-sized and enter promptly.
  raw.script.scenes[0]!.draft!.requests = [
    {
      kind: 'visual',
      category: 'nature',
      description: 'Solo framed visual',
      tags: ['solo'],
      role: 'hero',
      size: 'full',
      zone: 'center',
      trigger: 'cuối cùng',
    },
  ];
  raw.script.scenes[0]!.draft!.matches = [{ id: 51, name: 'Chủ thể 1' }];
  syncVoiceTimeline(raw, folder);
  const soloHero = raw.timeline.tracks.find((t) => t.id === 'voice-pipeline-visual-hero')!
    .clips[0]!;
  expect(soloHero.props.maxW).toBeGreaterThanOrEqual(0.4);
  expect(soloHero.props.maxH).toBeGreaterThanOrEqual(0.32);
  expect(soloHero.start).toBeLessThanOrEqual(Math.round(raw.timeline.fps * 0.35));
});

it('automatically falls back to VieNeu-TTS when primary cloud TTS hits quota', async () => {
  await editScript(data, file, { action: 'approve' }, ai);
  synthesize.mockRejectedValue(new ProviderError('quota'));
  const sampleAudio = await mockAdapters.tts.synthesize({ ...voice, text: 'Một câu thử' });
  const vieneuSpy = vi.fn(async () => sampleAudio);
  const result = await editScript(data, file, { action: 'voice', voice, approvedUsd: 0 }, ai, [], {
    ttsFallbacks: [
      { provider: 'vieneu-local', model: 'vieneu-tts-int8', voice: 'Binh', language: 'vi-VN' },
    ],
    synthesizeVieNeu: vieneuSpy,
  });
  expect(result).toMatchObject({
    kind: 'project',
    generated: 2,
    fallbackFrom: 'mock',
    usedVoice: { provider: 'vieneu-local' },
  });
  expect(vieneuSpy).toHaveBeenCalledTimes(2);
  synthesize.mockImplementation(async (_p, input) => mockAdapters.tts.synthesize(input));
});

it('assigns non-overlapping zones when adding scene assets, infers backgrounds, and supports slot updates', async () => {
  const store = new LibraryStore(data);
  try {
    const bgCat = store.categories().find((c) => c.slug === 'backgrounds')!;
    const objCat = store.categories().find((c) => c.slug === 'objects') ?? store.categories()[0]!;
    mkdirSync(join(store.root, bgCat.path), { recursive: true });
    mkdirSync(join(store.root, objCat.path), { recursive: true });
    const bgPath = bgCat.path + '/warm-paper.svg';
    const objPath = objCat.path + '/cup.svg';
    writeFileSync(
      join(store.root, bgPath),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"/>',
    );
    writeFileSync(
      join(store.root, objPath),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"/>',
    );
    const [bgId, objId] = store.upsert([
      { path: bgPath, categoryId: bgCat.id, kind: 'svg', name: 'Warm Paper', review: 'approved' },
      { path: objPath, categoryId: objCat.id, kind: 'svg', name: 'Coffee Cup', review: 'approved' },
    ]);

    const opened = project(await editScript(data, file, { action: 'open' }, ai));
    const sceneId = opened.scenes[0]!.id;
    // Mark first slot as center hero so adding another visual must choose a different zone.
    const firstReq = opened.scenes[0]!.assets!.requests[0]!;
    const centered = project(
      await editScript(
        data,
        file,
        {
          action: 'sceneAsset',
          revision: opened.revision,
          sceneId,
          op: 'update',
          slot: 0,
          request: { ...firstReq, role: 'hero', zone: 'center', size: 'medium' },
        },
        ai,
        [],
        { library: store },
      ),
    );
    expect(centered.scenes[0]!.assets!.requests[0]!.zone).toBe('center');

    // Add a foreground object -> must auto-avoid 'center'!
    const withObj = project(
      await editScript(
        data,
        file,
        { action: 'sceneAsset', revision: centered.revision, sceneId, op: 'add', libraryId: objId },
        ai,
        [],
        { library: store },
      ),
    );
    const addedObjReq = withObj.scenes[0]!.assets!.requests.at(-1)!;
    expect(addedObjReq.role).toBe('hero');
    expect(addedObjReq.zone).not.toBe('center');

    // Add a background asset -> must auto-infer role='background' & size='full'!
    const withBg = project(
      await editScript(
        data,
        file,
        { action: 'sceneAsset', revision: withObj.revision, sceneId, op: 'add', libraryId: bgId },
        ai,
        [],
        { library: store },
      ),
    );
    const addedBgReq = withBg.scenes[0]!.assets!.requests.at(-1)!;
    expect(addedBgReq.role).toBe('background');
    expect(addedBgReq.size).toBe('full');
  } finally {
    store.close();
  }
});

it('compiles AI-authored keyframes with easing curves into timeline clips', () => {
  const raw = migrateProject(JSON.parse(readFileSync(file, 'utf8')));
  const folder = dirname(file);
  mkdirSync(join(folder, 'assets'), { recursive: true });
  writeFileSync(
    join(folder, 'assets/rocket.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100"/></svg>',
  );
  raw.assets.push({
    id: 'library-77',
    type: 'svg',
    file: 'assets/rocket.svg',
    name: 'Rocket',
    license: '',
    source: '',
  });
  raw.script.scenes[0]!.draft!.requests = [
    {
      kind: 'visual',
      category: 'science',
      description: 'Launching rocket',
      tags: ['rocket'],
      role: 'hero',
      size: 'medium',
      zone: 'center',
      trigger: '',
      keyframes: [
        { at: 0, dx: 0, dy: 0.2, scale: 0.85, rotation: -4, opacity: 0, easing: 'easeOut' },
        { at: 0.5, dx: 0, dy: 0, scale: 1.0, rotation: 0, opacity: 1, easing: 'easeOut' },
        { at: 1, dx: 0.05, dy: -0.18, scale: 1.12, rotation: 4, opacity: 1, easing: 'easeInOut' },
      ],
    },
  ];
  raw.script.scenes[0]!.draft!.matches = [{ id: 77, name: 'Rocket' }];
  syncVoiceTimeline(raw, folder);
  const hero = raw.timeline.tracks.find((t) => t.id === 'voice-pipeline-visual-hero')!.clips[0]!;
  expect(hero.keyframes.length).toBeGreaterThanOrEqual(15);
  expect(hero.keyframes.some((k) => k.param === 'y' && k.easing === 'easeOut')).toBe(true);
  expect(hero.keyframes.some((k) => k.param === 'scale' && k.easing === 'easeInOut')).toBe(true);
  expect(hero.props.noEnter).toBe(true);
});

it('runs directorOptimize, omits title clips when titleMode is none, and enables staticBackdrop with cameraZoom', async () => {
  const raw = migrateProject(JSON.parse(readFileSync(file, 'utf8')));
  const folder = dirname(file);
  mkdirSync(join(folder, 'assets'), { recursive: true });
  writeFileSync(
    join(folder, 'assets/tree.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="80"/></svg>',
  );
  raw.assets.push({
    id: 'library-88',
    type: 'svg',
    file: 'assets/tree.svg',
    name: 'Canopy Tree',
    license: '',
    source: '',
  });
  raw.script.scenes[1]!.draft = {
    ...raw.script.scenes[1]!.draft!,
    onScreen: '',
    director: {
      intent: 'mechanism',
      aesthetic: 'paper-cutout',
      composition: 'focal-center',
      titleMode: 'none',
      titleZone: 'top',
      motionMode: 'camera-driven',
      camera: 'slow-push',
      transition: 'cut',
    },
    requests: [
      {
        kind: 'visual',
        category: 'nature',
        description: 'Canopy Tree',
        tags: ['tree'],
        role: 'hero',
        size: 'large',
        zone: 'center',
        essential: true,
      },
      {
        kind: 'visual',
        category: 'objects',
        description: 'Duplicate Tree Clutter',
        tags: ['tree'],
        role: 'accent',
        size: 'small',
        zone: 'bottom',
        essential: false,
      },
    ],
    matches: [
      { id: 88, name: 'Canopy Tree' },
      { id: 88, name: 'Canopy Tree' },
    ],
  };
  writeFileSync(file, JSON.stringify(raw));

  const viewState = await editScript(data, file, { action: 'open' }, ai);
  expect(viewState.kind).toBe('project');
  if (viewState.kind !== 'project') return;

  const optimized = await editScript(
    data,
    file,
    { action: 'directorOptimize', revision: viewState.project.revision },
    ai,
  );
  expect(optimized.kind).toBe('project');
  if (optimized.kind !== 'project') return;

  const s2 = optimized.project.scenes[1]!;
  expect(s2.assets?.requests).toHaveLength(1);
  expect(s2.assets?.directorReport?.prunedAssets.length).toBeGreaterThanOrEqual(1);
  expect(s2.assets?.directorReport?.qualityScore).toBeGreaterThanOrEqual(80);

  const afterRaw = migrateProject(JSON.parse(readFileSync(file, 'utf8')));
  syncVoiceTimeline(afterRaw, folder);
  const sceneClips = afterRaw.timeline.tracks.find((t) => t.kind === 'scenes')!.clips;
  const textClips = afterRaw.timeline.tracks.find((t) => t.kind === 'text')?.clips ?? [];
  expect(sceneClips[0]!.props.staticBackdrop).toBe(true);
  expect(sceneClips[1]!.effects.some((e) => e.name === 'cameraZoom')).toBe(true);
  expect(
    textClips.some(
      (c) =>
        c.start >= sceneClips[1]!.start && c.start < sceneClips[1]!.start + sceneClips[1]!.duration,
    ),
  ).toBe(false);
});
