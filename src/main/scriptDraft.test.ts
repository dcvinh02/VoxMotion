import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LibraryStore } from '../library/store';
import { generateScript, saveScriptDraft, sourceIssues } from './scriptDraft';
import { mockAdapters } from './dev/providerMock';
import type { ScriptResponse } from '../core/project/scriptDraft';

let dir: string;
let store: LibraryStore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'vox-script-'));
  mkdirSync(join(dir, 'library'));
  store = new LibraryStore(dir);
});
afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

const brief = {
  topic: 'Trees',
  purpose: 'Explain',
  audience: 'Everyone',
  tone: 'Curious',
  seconds: 8,
  language: 'en',
  sources: [
    {
      title: 'Local report',
      content: 'Tree cover is 5%. The report says shade matters.',
      source: 'Field survey',
    },
  ],
};
const scene = {
  title: 'Shade',
  narration: 'Shade changes a street.',
  onScreen: 'Tree cover is 5%.',
  seconds: 4,
  template: 'hook',
  textStyle: 'ink',
  cues: [],
  effects: [],
  claims: [{ value: '5%', sourceId: 'source-1' }],
  requests: [{ kind: 'visual', category: 'nature', description: 'tree', tags: ['tree'] }],
} as const;
const good: ScriptResponse = JSON.parse(
  JSON.stringify({ title: 'Trees', scenes: [scene, { ...scene, template: 'closing' }] }),
);
const response = (value: unknown) => ({ text: JSON.stringify(value), usage: {} });

it('repairs malformed responses and a missing closing scene, then resolves approved assets by type and category', async () => {
  const nature = store.categories().find((c) => c.slug === 'nature')!;
  const path = nature.path + '/tree.svg';
  mkdirSync(join(store.root, nature.path), { recursive: true });
  writeFileSync(join(store.root, path), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  store.upsert([
    {
      path,
      categoryId: nature.id,
      kind: 'svg',
      name: 'Tree',
      labels: { en: ['tree'], vi: [] },
      review: 'approved',
    },
  ]);
  const generateFor = vi
    .fn()
    .mockResolvedValueOnce({ text: 'bad' })
    .mockResolvedValueOnce(response({ ...good, scenes: [scene, scene] }))
    .mockResolvedValueOnce(response(good));
  const result = await generateScript(brief, store, { generateFor });
  expect(generateFor).toHaveBeenCalledTimes(3);
  expect(result.scenes[0]?.matches[0]?.name).toBe('Tree');
  const saved = saveScriptDraft(dir, store, result, true);
  const project = JSON.parse(readFileSync(join(saved.folder, 'project.json'), 'utf8'));
  expect(saved.folder).toContain('demo-projects');
  expect(project).toMatchObject({
    meta: { mock: true },
    script: { status: 'draft', promptVersion: 'script-v1' },
  });
  expect(readFileSync(join(saved.folder, project.assets[0].file), 'utf8')).toContain('<svg');
});

it('marks fabricated figures even when a source ID exists and caps repair attempts', async () => {
  const madeUp = structuredClone(good);
  madeUp.scenes[0]!.onScreen = 'Tree cover is 50%.';
  madeUp.scenes[0]!.claims[0]!.value = '50%';
  expect(sourceIssues(madeUp.scenes[0]!, { sources: brief.sources })).toContain('50%');
  const generateFor = vi.fn().mockResolvedValue(response(madeUp));
  const result = await generateScript(brief, store, { generateFor });
  expect(generateFor).toHaveBeenCalledTimes(3);
  expect(result.scenes[0]?.issues).toContain('50%');
  expect(result.scenes[0]?.matches).toEqual([null]);
  generateFor.mockReset().mockResolvedValue({ text: '{}' });
  await expect(generateScript(brief, store, { generateFor })).rejects.toThrow('response');
  expect(generateFor).toHaveBeenCalledTimes(3);
});

it('runs the development provider for a bilingual mock draft', async () => {
  for (const language of ['vi', 'en']) {
    const generateFor = vi.fn((_job, request) =>
      mockAdapters.llm.generate({ ...request, model: 'mock' }),
    );
    const result = await generateScript({ ...brief, language, seconds: 13 }, store, {
      generateFor,
    });
    expect(result.scenes.reduce((n, s) => n + s.seconds, 0)).toBe(13);
    expect(result.scenes.at(-1)?.template).toBe('closing');
    expect(generateFor).toHaveBeenCalledTimes(1);
  }
});

it('asks once for genuine ties and rejects IDs outside the bounded list', async () => {
  const nature = store.categories().find((c) => c.slug === 'nature')!;
  store.upsert(
    Array.from({ length: 14 }, (_, i) => ({
      path: nature.path + '/tree-' + i + '.svg',
      categoryId: nature.id,
      kind: 'svg',
      name: 'Tree',
      review: 'approved',
      labels: { en: ['tree'], vi: [] },
    })),
  );
  const generateFor = vi
    .fn()
    .mockResolvedValueOnce(response(good))
    .mockResolvedValueOnce(response({ choices: [{ slot: '0:0', assetId: 999 }] }));
  const result = await generateScript(brief, store, { generateFor });
  expect(generateFor).toHaveBeenCalledTimes(2);
  const shortlist = JSON.parse(generateFor.mock.calls[1]?.[1].prompt.split('\n').at(-1));
  expect(shortlist.flatMap((item: { options: unknown[] }) => item.options)).toHaveLength(12);
  expect(result.scenes[0]?.matches[0]?.id).not.toBe(999);
});

it('copies an attached image into the chosen format and rejects missing attachments before charging', async () => {
  const id = 'a'.repeat(64);
  const input = { ...brief, format: '16:9', auto: true, attachments: [{ id, name: 'Tree.png' }] };
  const generateFor = vi.fn().mockResolvedValue(response(good));
  await expect(generateScript(input, store, { generateFor })).rejects.toThrow('invalid');
  expect(generateFor).not.toHaveBeenCalled();
  const folder = join(dir, 'cache', 'brief-images');
  mkdirSync(folder, { recursive: true });
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Vr5cAAAAASUVORK5CYII=',
    'base64',
  );
  writeFileSync(join(folder, id + '.png'), png);
  const saved = saveScriptDraft(
    dir,
    store,
    await generateScript(input, store, { generateFor }),
    true,
  );
  const project = JSON.parse(readFileSync(saved.projectFile, 'utf8'));
  expect(project.settings.format).toBe('16:9');
  expect(project.script.brief.auto).toBe(true);
  expect(readFileSync(join(saved.folder, project.assets[0].file))).toEqual(png);
});

it('writes a target longer than ten minutes as bounded sections', async () => {
  const generateFor = vi.fn(async (_job, request) => {
    const { brief: input } = JSON.parse(
      request.prompt.split('SCRIPT_BRIEF_JSON\n')[1].split('\n')[0],
    );
    const count = Math.ceil(input.seconds / 6);
    const seconds = Math.floor(input.seconds / count);
    return response({
      title: 'Long project',
      scenes: Array.from({ length: count }, (_, index) => ({
        ...scene,
        claims: [],
        onScreen: 'Tree shade',
        seconds: seconds + Number(index < input.seconds % count),
        template: index === 0 ? 'hook' : index === count - 1 ? 'closing' : 'list',
      })),
    });
  });
  const result = await generateScript({ ...brief, seconds: 660 }, store, { generateFor });
  expect(generateFor).toHaveBeenCalledTimes(6);
  expect(result.scenes.reduce((sum, item) => sum + item.seconds, 0)).toBe(660);
  expect(result.scenes.length).toBeGreaterThan(40);
  expect(saveScriptDraft(dir, store, result, true).folder).toBeTruthy();
});

it('snapshots the requested brand and skips the app default on explicit opt-out', async () => {
  const first = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Fixture Default',
    contacts: [],
    callToAction: '',
    color: '#667c82',
    font: 'sans-serif' as const,
    watermark: { position: 'top-right' as const, opacity: 0.4 },
    opening: '',
    closing: 'Closing A',
  };
  const selected = { ...first, id: '22222222-2222-4222-8222-222222222222', closing: 'Closing B' };
  const brands = { profiles: [first, selected], defaultId: first.id };
  const generateFor = vi.fn().mockResolvedValue(response(good));
  for (const [choice, expected] of [
    [undefined, first],
    [selected.id, selected],
    ['none', undefined],
  ] as const) {
    const result = await generateScript({ ...brief, brandId: choice }, store, { generateFor });
    const saved = saveScriptDraft(dir, store, result, true, brands);
    expect(JSON.parse(readFileSync(saved.projectFile, 'utf8')).settings.brand).toEqual(expected);
  }
});

it('omits post instructions and schema entirely when the feature is off', async () => {
  const { DEFAULT_SOCIAL } = await import('@core/project/social');
  const generateFor = vi.fn().mockResolvedValue(response(good));
  await generateScript(
    brief,
    store,
    { generateFor },
    { ...DEFAULT_SOCIAL, enabled: false, fixedHashtags: ['privacy-marker'] },
  );
  expect(generateFor).toHaveBeenCalledTimes(1);
  const request = generateFor.mock.calls[0]![1];
  expect(JSON.stringify(request)).not.toMatch(/privacy-marker|Write one post|"posts"/);
});

it('adds posts in the same script call, enforces platform limits and flags unsupported numbers', async () => {
  const { DEFAULT_SOCIAL, socialText, SOCIAL_PLATFORMS } = await import('@core/project/social');
  const raw = {
    platform: 'Instagram',
    title: 'Unsupported growth 93%',
    body: 'test '.repeat(400),
    hashtags: ['#green', '#GREEN', '#city'],
    claims: [],
  };
  const generateFor = vi.fn().mockResolvedValue(response({ ...good, posts: [raw] }));
  const result = await generateScript(
    brief,
    store,
    { generateFor },
    {
      ...DEFAULT_SOCIAL,
      enabled: true,
      platforms: ['Instagram'],
      length: 'long',
      fixedHashtags: ['#required'],
    },
  );
  expect(generateFor).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(generateFor.mock.calls[0]![1])).toContain('"posts"');
  const post = result.posts![0]!;
  expect(post.issues).toContain('93%');
  expect(post.hashtags.map((tag) => tag.toLowerCase())).toEqual(['#required', '#green', '#city']);
  expect([...socialText(post)].length).toBeLessThanOrEqual(SOCIAL_PLATFORMS.Instagram.caption);
});
