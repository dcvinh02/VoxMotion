import {
  createWriteStream,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import { expect, it } from 'vitest';
import type { ImportDecision } from '@core/libraryImport';
import { encodeWav, readWavInfo } from '../audio/wav';
import { LibraryStore } from './store';
import {
  approveImports,
  exportLibraryPackage,
  importLibraryPackage,
  pendingImports,
  stageImports,
} from './imports';

const font = readFileSync(
  'node_modules/@fontsource/be-vietnam-pro/files/be-vietnam-pro-vietnamese-600-normal.woff2',
);
const svg = (index: number) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><title>${index}</title></svg>`,
  );
const wav = (index: number) => encodeWav(new Float32Array(200).fill(index / 500), { channels: 1 });

it('stages a mixed 500-file zip, asks about duplicates, batch approves, and round-trips library metadata', async () => {
  const home = mkdtempSync(join(tmpdir(), 'vox-import-'));
  const makeStore = (dir: string) => {
    mkdirSync(join(dir, 'imports'), { recursive: true });
    mkdirSync(join(dir, 'library', 'thumbnails'), { recursive: true });
    return new LibraryStore(dir);
  };
  const store = makeStore(join(home, 'first'));
  const destination = makeStore(join(home, 'second'));
  const work = { signal: new AbortController().signal, progress: () => undefined };
  // Unit tests replace only Electron screenshot capture. The real capture and
  // audio decoding run through IPC in library.spec.ts.
  const thumbnail = async (file: string, kind: string) => {
    if (kind === 'music') readWavInfo(readFileSync(file));
    return Buffer.from('thumbnail');
  };
  try {
    const archive = join(home, '500.zip');
    const zip = new ZipFile();
    for (let index = 0; index < 495; index++) {
      if (index % 2) zip.addBuffer(wav(index), `calm/ BẢN __${index} .WAV`);
      else zip.addBuffer(svg(index), `animals/Tệp lộn xộn #${index}.SVG`);
    }
    zip.addBuffer(svg(2), 'Trùng hình.svg');
    zip.addBuffer(font, 'Font lộn xộn.WOFF2');
    zip.addBuffer(Buffer.from('bad font'), 'hỏng.otf');
    zip.addBuffer(Buffer.from('<svg><script/></svg>'), 'unsafe.svg');
    zip.addBuffer(Buffer.from('ignored'), 'not supported.txt');
    zip.end();
    await pipeline(zip.outputStream, createWriteStream(archive));
    const staged = await stageImports(store, [archive], thumbnail, work);
    expect(staged.count).toBe(497);
    expect(staged.issues).toEqual([
      { path: 'hỏng.otf', reason: 'invalid' },
      { path: 'unsafe.svg', reason: 'invalid' },
      { path: 'not supported.txt', reason: 'unsupported' },
    ]);
    expect([...store.assets()]).toHaveLength(0);
    const reopened = new LibraryStore(join(home, 'first'));
    const pending = pendingImports(reopened);
    reopened.close();
    const duplicate = pending.find((item) => item.duplicate)!;
    expect(duplicate.duplicate).toBe('animals/Tệp lộn xộn #2.SVG');
    expect(pending[0]?.confidence).toBe(duplicate.confidence);
    await expect(
      approveImports(store, [{ id: duplicate.id, edit: duplicate.edit, action: 'approve' }], work),
    ).rejects.toThrow('duplicates');

    const other = store.categories().find(({ slug }) => slug === 'animals')!;
    store.editCategory({
      id: other.id,
      parentId: other.parentId!,
      slug: other.slug,
      vi: 'Động vật giấy',
      en: 'Paper animals',
    });
    const custom = store.editCategory({ parentId: other.id, slug: 'cats', vi: 'Mèo', en: 'Cats' });
    destination.editCategory({
      parentId: destination.categories().find(({ slug }) => slug === 'people')!.id,
      slug: 'unrelated',
      vi: 'Khác',
      en: 'Unrelated',
    });
    const decisions: ImportDecision[] = pending.map(({ id, edit, duplicate }) => ({
      id,
      action: duplicate ? 'skip' : 'approve',
      edit:
        edit.kind === 'svg'
          ? {
              ...edit,
              categoryId: custom.id,
              name: 'Mèo giấy',
              source: 'Kho mẫu',
              labels: { vi: ['Mèo', 'Giấy'], en: ['Cat'] },
              license: 'CC0',
            }
          : edit,
    }));
    expect(await approveImports(store, decisions, work)).toBe(496);
    expect(pendingImports(store)).toEqual([]);
    expect(readdirSync(join(home, 'first', 'imports'))).toEqual([]);
    const approved = [...store.assets()];
    const cat = approved.find(({ kind }) => kind === 'svg')!;
    expect(cat.path).toBe('images/animals/cats/svg_animals_cats_meo-giay_1.svg');
    expect(
      store.search({ text: 'meo', labels: ['giay'], categoryId: custom.id }).items,
    ).not.toHaveLength(0);
    for (const asset of approved)
      expect(readFileSync(store.file(asset.thumbnail!), 'utf8')).toBe('thumbnail');
    store.setUses(cat.id, 4);
    store.upsert([
      { ...cat, description: 'Đã chỉnh sửa', parts: [{ id: 'part-body-1', type: 'body' }] },
    ]);

    const exported = join(home, 'VoxMotion.zip');
    expect(await exportLibraryPackage(store, exported, work)).toBe(496);
    expect(await importLibraryPackage(destination, exported, thumbnail, work)).toBe(496);
    expect(pendingImports(destination)).toEqual([]);
    expect(destination.categories().find(({ path }) => path === other.path)?.vi).toBe(
      'Động vật giấy',
    );
    const { id: categoryId } = destination.categories().find(({ path }) => path === custom.path)!;
    expect(categoryId).not.toBe(custom.id);
    const original = [...store.assets()].map(({ id: _id, thumbnail: _thumb, ...asset }) => ({
      ...asset,
      categoryId: asset.categoryId === custom.id ? categoryId : asset.categoryId,
    }));
    expect(
      [...destination.assets()].map(({ id: _id, thumbnail: _thumb, ...asset }) => asset),
    ).toEqual(original);

    const file = join(home, 'copy of approved.svg');
    writeFileSync(file, svg(2));
    expect((await stageImports(destination, [file], thumbnail, work)).count).toBe(1);
    const stagedAgain = pendingImports(destination)[0]!;
    expect(stagedAgain.duplicate).toMatch(/^images\/animals\/cats\//);
    expect(
      await approveImports(
        destination,
        [{ id: stagedAgain.id, edit: stagedAgain.edit, action: 'keep' }],
        work,
      ),
    ).toBe(1);
  } finally {
    store.close();
    destination.close();
    rmSync(home, { recursive: true, force: true });
  }
}, 30_000);
