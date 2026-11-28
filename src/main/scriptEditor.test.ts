import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
