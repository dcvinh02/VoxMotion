import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LibraryStore } from '../library/store';
import {
  buildLibraryCatalog,
  candidatesFor,
  generateScript,
  saveScriptDraft,
  scriptParts,
  sourceIssues,
} from './scriptDraft';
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

it('normalizes numeric ranges and ignores non-numeric prose claims while catching fabricated numbers', () => {
  const sources = [
    {
      id: 'source-1',
      title: 'Hội An',
      content: 'Từ thế kỷ 16 đến 18, Hội An đón thương thuyền quốc tế.',
    },
  ];
  expect(
    sourceIssues(
      {
        title: 'Thương cảng',
        narration: 'Hội An phát triển mạnh từ thế kỷ 16 đến 18.',
        onScreen: 'Thế kỷ 16-18: Thương cảng sầm uất',
        claims: [
          { value: 'thế kỷ 16 đến 18', sourceId: 'source-1' },
          { value: 'Hội An là cảng giao thương nhộn nhịp', sourceId: 'source-1' },
        ],
      },
      { sources },
    ),
  ).toEqual([]);
  expect(
    sourceIssues(
      {
        title: 'Thương cảng',
        narration: 'Có 999 tàu ghé bến.',
        onScreen: '999 tàu buôn',
        claims: [{ value: '999', sourceId: 'source-1' }],
      },
      { sources },
    ),
  ).toContain('999');
});

it('strips bracketed categories, resolves music regardless of bogus category, and forwards complexity density', async () => {
  const nature = store.categories().find((c) => c.slug === 'nature')!;
  const calm = store.categories().find((c) => c.path === 'audio/music/calm')!;
  store.upsert([
    {
      path: nature.path + '/sky.svg',
      categoryId: nature.id,
      kind: 'svg',
      name: 'Trời xanh',
      labels: { vi: ['trời xanh'], en: ['sky'] },
      review: 'approved',
    },
    {
      path: calm.path + '/gentle.ogg',
      categoryId: calm.id,
      kind: 'music',
      name: 'Nhạc nhẹ nhàng',
      labels: { vi: ['nhẹ nhàng'], en: ['gentle'] },
      review: 'approved',
    },
  ]);
  expect(
    candidatesFor(store, {
      kind: 'visual',
      category: '[nature]',
      description: 'sky',
      tags: ['trời xanh'],
    }).map((a) => a.name),
  ).toContain('Trời xanh');
  expect(
    candidatesFor(store, {
      kind: 'music',
      category: '[backgrounds]',
      description: 'traditional acoustic tune',
      tags: ['traditional'],
    }).map((a) => a.name),
  ).toContain('Nhạc nhẹ nhàng');

  const generateFor = vi.fn().mockResolvedValue(response(good));
  await generateScript({ ...brief, complexity: 'rich' }, store, { generateFor });
  const payload = JSON.parse(
    generateFor.mock.calls[0]?.[1].prompt.split('\nSCRIPT_BRIEF_JSON\n')[1] ?? '{}',
  );
  expect(payload.visualDensity).toEqual({ minLayers: 7, maxLayers: 10, visualRequests: 9 });
});

it('supports 15-minute scripts via chunked parts, repairs minor duration drift, and aborts cleanly on cancel', async () => {
  const parts900 = scriptParts(900);
  expect(parts900.length).toBeGreaterThan(1);
  expect(parts900.reduce((sum, n) => sum + n, 0)).toBe(900);

  // Minor duration drift (10s returned for 8s brief) + markdown code fence + unknown textStyle should reconcile on attempt 1.
  const drifted = structuredClone(good);
  drifted.scenes[0]!.seconds = 5;
  drifted.scenes[1]!.seconds = 5;
  drifted.scenes[0]!.textStyle = 'nonexistent-style';
  drifted.scenes[0]!.cues = [{ at: 6, label: 'Shade' }];
  const generateFor = vi.fn().mockResolvedValue({
    text: '```json\n' + JSON.stringify(drifted) + '\n```',
    usage: {},
  });
  const reconciled = await generateScript(brief, store, { generateFor });
  expect(generateFor).toHaveBeenCalledTimes(1);
  expect(reconciled.scenes.reduce((n, s) => n + s.seconds, 0)).toBe(8);
  expect(reconciled.scenes[0]!.cues[0]!.at).toBeLessThan(reconciled.scenes[0]!.seconds);

  // Cancellation aborts immediately without calling the provider.
  const controller = new AbortController();
  controller.abort();
  const neverCalled = vi.fn();
  await expect(
    generateScript(brief, store, { generateFor: neverCalled }, controller.signal),
  ).rejects.toThrow('cancelled');
  expect(neverCalled).not.toHaveBeenCalled();
});

it('auto-enriches scenes with editorial backgrounds, Vox SFX, and music when approved in library', async () => {
  const bgCat = store.categories().find((c) => c.slug === 'backgrounds')!;
  const sfxCat = store.categories().find((c) => c.path.includes('audio/sfx'))!;
  const musicCat = store.categories().find((c) => c.path.includes('audio/music'))!;
  store.upsert([
    {
      path: bgCat.path + '/paper-cream.png',
      categoryId: bgCat.id,
      kind: 'image',
      name: 'Paper Cream Backdrop',
      labels: { en: ['paper', 'background'], vi: ['giấy', 'nền'] },
      review: 'approved',
    },
    {
      path: sfxCat.path + '/paper-whoosh.wav',
      categoryId: sfxCat.id,
      kind: 'sfx',
      name: 'Paper Whoosh',
      labels: { en: ['paper', 'whoosh'], vi: ['giấy'] },
      review: 'approved',
    },
    {
      path: musicCat.path + '/calm-bed.ogg',
      categoryId: musicCat.id,
      kind: 'music',
      name: 'Calm Editorial',
      labels: { en: ['calm'], vi: ['nhẹ'] },
      review: 'approved',
    },
  ]);
  const generateFor = vi.fn().mockResolvedValue(response(good));
  const result = await generateScript(brief, store, { generateFor });
  expect(
    result.scenes[0]?.requests.some(
      (r, i) => r.role === 'background' && result.scenes[0]?.matches[i],
    ),
  ).toBe(true);
  expect(
    result.scenes[0]?.requests.some((r, i) => r.kind === 'sfx' && result.scenes[0]?.matches[i]),
  ).toBe(true);
  expect(
    result.scenes[0]?.requests.some((r, i) => r.kind === 'music' && result.scenes[0]?.matches[i]),
  ).toBe(true);

  const catalog = buildLibraryCatalog(store, { ...brief, language: 'en' }, false);
  expect(catalog?.backgrounds).toContain('Paper Cream Backdrop');
  expect(catalog?.sfx).toContain('Paper Whoosh');
  expect(catalog?.music).toContain('Calm Editorial');
});
