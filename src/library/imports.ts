import { createHash, randomUUID } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  constants,
  copyFileSync,
  existsSync,
  lstatSync,
  statSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, join, posix } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setImmediate } from 'node:timers/promises';
import { SaxesParser } from 'saxes';
import { openPromise, type Entry } from 'yauzl';
import { ZipFile } from 'yazl';
import { z } from 'zod';
import { assetInput, categoryLabel, categorySlug, type LibraryAsset } from '@core/library';
import {
  categoryRoot,
  IMPORT_AUDIO_KINDS,
  isImportAudio,
  importDecision,
  type ImportItem,
  type ImportProgress,
  type ImportResult,
} from '@core/libraryImport';
import { FONT_EXTENSIONS, textStyleSchema } from '@core/textStyles';
import { slugify } from '../main/demoProject';
import { inspectFont } from '../main/typographyLibrary';
import type { LibraryStore } from './store';
import { tagImage, type tagAudio, type Pixels } from './autoTag';

const MAX_FILE = 32 * 1024 * 1024;
const MAX_ENTRIES = 100_000;
const MAX_EXPANDED = 16 * 1024 ** 3;
const audio = ['.wav', '.mp3', '.ogg', '.m4a', '.flac', '.aac'];
const images = ['.png', '.jpg', '.jpeg', '.webp', '.heic', '.gif'];
const manifestName = 'voxmotion-library.json';
type Work = { signal: AbortSignal; progress: (p: ImportProgress) => void };
type Thumbnail = (
  file: string,
  kind: LibraryAsset['kind'],
  inspect?: (pixels: Pixels) => void,
) => Promise<Buffer>;
type Recognition = {
  audio: (file: string) => Promise<ReturnType<typeof tagAudio>>;
  removeBackground?: boolean;
  visual?: (
    pixels: Pixels,
    categories: ReturnType<LibraryStore['categories']>,
    base: ReturnType<typeof tagImage>,
  ) => Promise<ReturnType<typeof tagImage>>;
  mockLabels?: ImportItem['edit']['labels'];
};
const digest = async (file: string) => {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
};
const extOf = (file: string) => extname(file).toLowerCase();
const folder = (store: LibraryStore) => join(store.root, '..', 'imports');
const itemPath = (store: LibraryStore, item: ImportItem) => join(folder(store), item.id + item.ext);
const thumbPath = (store: LibraryStore, id: string) => join(folder(store), id + '.preview.png');

function kindOf(ext: string): LibraryAsset['kind'] | undefined {
  if (ext === '.svg') return 'svg';
  if (images.includes(ext)) return 'image';
  if (audio.includes(ext)) return 'music';
  if (FONT_EXTENSIONS.some((value) => '.' + value === ext)) return 'font';
}

function saveItem(store: LibraryStore, item: ImportItem) {
  const path = join(folder(store), item.id + '.import.json');
  const tmp = path + '.tmp';
  try {
    writeFileSync(tmp, JSON.stringify(item));
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
}

export function pendingImports(store: LibraryStore): ImportItem[] {
  return readdirSync(folder(store))
    .filter((name) => name.endsWith('.import.json'))
    .map((name) => JSON.parse(readFileSync(join(folder(store), name), 'utf8')) as ImportItem)
    .filter((item) => existsSync(itemPath(store, item)))
    .sort((a, b) => a.confidence - b.confidence || Number(!!a.duplicate) - Number(!!b.duplicate));
}

export function stagedPreview(store: LibraryStore, id: unknown) {
  const key = z.uuid().parse(id);
  const item = JSON.parse(
    readFileSync(join(folder(store), key + '.import.json'), 'utf8'),
  ) as ImportItem;
  if (item.id !== key || !kindOf(item.ext)) throw new Error('Staged asset missing');
  return { file: itemPath(store, item), thumbnail: thumbPath(store, key), item };
}

function safeSvg(file: string) {
  const xml = new SaxesParser({ xmlns: true });
  let root = false;
  const parts: NonNullable<ImportItem['parts']> = [];
  const unsafe = () => {
    throw new Error('Unsafe SVG');
  };
  xml.on('doctype', unsafe);
  xml.on('processinginstruction', unsafe);
  xml.on('opentag', (tag) => {
    if (!root) {
      root = true;
      if (tag.local !== 'svg' || !['', 'http://www.w3.org/2000/svg'].includes(tag.uri)) unsafe();
    }
    if (
      [
        'script',
        'foreignobject',
        'style',
        'animate',
        'animatetransform',
        'animatemotion',
        'set',
      ].includes(tag.local.toLowerCase())
    )
      unsafe();
    if (tag.local === 'g') {
      const id = tag.attributes.id?.value;
      const type = id && /^part-([a-z-]+)-[0-9]+$/.exec(id)?.[1];
      if (id && type && id.length <= 160 && type.length <= 80 && parts.length < 1000)
        parts.push({ id, type });
    }
    for (const { local, value } of Object.values(tag.attributes)) {
      if (/^on/i.test(local) || (/^(?:src|href)$/i.test(local) && !value.trim().startsWith('#')))
        unsafe();
      if (/url\s*\(\s*(?!['"]?#)|@import|\\/i.test(value) && !/^xmlns/i.test(local)) unsafe();
    }
  });
  xml.write(readFileSync(file, 'utf8')).close();
  if (!root) unsafe();
  return parts;
}

function staticGif(bytes: Buffer) {
  if (!/^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6)) || bytes.length < 14)
    throw new Error('Invalid GIF');
  const colorTable = (flags: number) => (flags & 128 ? 3 << ((flags & 7) + 1) : 0);
  let pos = 13 + colorTable(bytes[10]!);
  let frames = 0;
  while (pos < bytes.length) {
    const tag = bytes[pos++];
    if (tag === 0x3b && frames === 1) return;
    if (tag === 0x2c && ++frames === 1) pos += 10 + colorTable(bytes[pos + 8]!);
    else if (tag === 0x21) pos++;
    else break;
    for (;;) {
      const size = bytes[pos++];
      if (size === 0 || size === undefined) break;
      pos += size;
    }
  }
  throw new Error('Invalid or animated GIF');
}

async function checkedPreview(file: string, kind: LibraryAsset['kind'], thumbnail: Thumbnail) {
  const ext = extOf(file);
  if (kind === 'font') inspectFont(file);
  if (kind === 'text-style') textStyleSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  const parts = ext === '.svg' ? safeSvg(file) : undefined;
  if (ext === '.gif') staticGif(readFileSync(file));
  return { png: await thumbnail(file, kind), parts };
}

async function* diskFiles(
  file: string,
  name: string,
): AsyncGenerator<{ file: string; name: string }> {
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (!info?.isDirectory()) {
    yield { file, name };
    return;
  }
  for (const child of readdirSync(file).sort())
    yield* diskFiles(join(file, child), name + '/' + child);
}

async function visitZip(
  file: string,
  work: Work,
  visit: (entry: Entry, extract: (to: string) => Promise<void>) => Promise<void>,
) {
  const zip = await openPromise(file, { lazyEntries: true, strictFileNames: true });
  let expanded = 0;
  try {
    if (zip.entryCount > MAX_ENTRIES) throw new Error('ZIP entry limit exceeded');
    for await (const entry of zip.eachEntry()) {
      work.signal.throwIfAborted();
      if (entry.fileName.endsWith('/')) continue;
      await visit(entry, async (to) => {
        expanded += entry.uncompressedSize;
        if (entry.uncompressedSize > MAX_FILE || expanded > MAX_EXPANDED)
          throw new Error('ZIP size limit exceeded');
        await pipeline(
          await zip.openReadStreamPromise(entry),
          createWriteStream(to, { flags: 'wx' }),
          { signal: work.signal },
        );
      });
    }
  } finally {
    zip.close();
  }
}

async function libraryDuplicates(store: LibraryStore, work: Work) {
  const bySize = new Map<number, { file: string; path: string }[]>();
  let seen = 0;
  for (const { path } of store.assets()) {
    if (++seen % 128 === 0) await setImmediate();
    work.signal.throwIfAborted();
    try {
      const file = store.file(path);
      const stat = statSync(file);
      if (!stat.isFile() || stat.size > MAX_FILE) continue;
      const peers = bySize.get(stat.size) ?? [];
      peers.push({ file, path });
      bySize.set(stat.size, peers);
    } catch {
      // Files already removed from disk cannot be duplicates.
    }
  }
  const hashed = new Map<string, string>();
  return async (hash: string, size: number) => {
    const peers = bySize.get(size) ?? [];
    bySize.delete(size);
    for (const { file, path } of peers) {
      work.signal.throwIfAborted();
      hashed.set(await digest(file), path);
    }
    return hashed.get(hash);
  };
}

export async function stageImports(
  store: LibraryStore,
  paths: string[],
  thumbnail: Thumbnail,
  work: Work,
  recognition?: Recognition,
): Promise<ImportResult> {
  const findDuplicate = await libraryDuplicates(store, work);
  const found = new Map<string, string>();
  for (const item of pendingImports(store))
    if (!found.has(item.hash)) found.set(item.hash, item.original);
  const categories = store.categories();
  const batch = randomUUID();
  const result: ImportResult = { count: 0, issues: [] };
  let done = 0;

  async function stage(original: string, size: number, copy: (to: string) => void | Promise<void>) {
    work.signal.throwIfAborted();
    if (++done > MAX_ENTRIES) throw new Error('Import file count limit exceeded');
    work.progress({ done });
    const ext = extOf(original);
    const detected = kindOf(ext);
    if (!detected || size < 0 || size > MAX_FILE) {
      result.issues.push({
        path: original,
        reason: !detected ? 'unsupported' : size < 0 ? 'invalid' : 'limit',
      });
      return;
    }
    const parents = original.toLowerCase().split('/').slice(0, -1).map(slugify);
    const audioHint =
      detected === 'music' && IMPORT_AUDIO_KINDS.find((kind) => parents.includes(kind));
    const kind = audioHint || detected;
    const choices = categories.filter((category) => category.root === categoryRoot(kind));
    const guess = [...choices].reverse().find((category) => parents.includes(category.slug));
    const name = (posix.basename(original, posix.extname(original)).trim() || kind).slice(0, 200);
    const item: ImportItem = {
      id: randomUUID(),
      original,
      ext,
      batch,
      hash: '',
      confidence: guess ? 0.45 : kind === 'font' ? 0.9 : 0.2,
      edit: {
        categoryId: (guess ?? choices[0])!.id,
        kind,
        name,
        labels: { vi: slugify(name).split('-').filter(Boolean).slice(0, 8), en: [] },
        license: '',
        source: '',
      },
    };
    const target = itemPath(store, item);
    const preview = thumbPath(store, item.id);
    try {
      await copy(target);
      item.hash = await digest(target);
      item.duplicate = found.get(item.hash) ?? (await findDuplicate(item.hash, size));
      let pixels: Pixels | undefined;
      const { png, parts } = await checkedPreview(
        target,
        kind,
        recognition
          ? (file, mime) =>
              thumbnail(file, mime, (value) => {
                pixels = value;
              })
          : thumbnail,
      );
      if (parts?.length) item.parts = parts;
      if (recognition) {
        let visual =
          pixels &&
          tagImage(pixels, kind === 'svg', parts?.length ?? 0, !!recognition.removeBackground);
        if (pixels && visual && recognition.visual)
          visual = await recognition.visual(pixels, categories, visual);
        const sound = isImportAudio(kind) ? await recognition.audio(target) : undefined;
        const tagged = sound || visual;
        if (tagged) {
          const classified = sound?.kind ?? kind;
          const valid = categories.filter((category) => category.root === categoryRoot(classified));
          const preferred =
            valid.find(({ slug }) => slug === tagged.slug) ??
            (classified === kind && tagged.confidence < 0.56 ? guess : undefined);
          item.edit = {
            ...item.edit,
            kind: classified,
            categoryId: (preferred ?? valid[0])!.id,
            labels: tagged.labels,
          };
          item.confidence = tagged.confidence;
          if (sound) item.audio = sound.audio;
          if (visual) item.analysis = visual.analysis;
          if (recognition.mockLabels)
            item.edit.labels = {
              vi: [...item.edit.labels.vi, ...recognition.mockLabels.vi],
              en: [...item.edit.labels.en, ...recognition.mockLabels.en],
            };
        }
      }
      work.signal.throwIfAborted();
      writeFileSync(preview, png, { flag: 'wx' });
      saveItem(store, item);
      if (!item.duplicate) found.set(item.hash, original);
      result.count++;
    } catch {
      rmSync(target, { force: true });
      rmSync(preview, { force: true });
      work.signal.throwIfAborted();
      result.issues.push({ path: original, reason: 'invalid' });
    }
  }

  for (const path of paths) {
    const zip = extOf(path) === '.zip' && lstatSync(path, { throwIfNoEntry: false })?.isFile();
    if (zip) {
      try {
        await visitZip(path, work, (entry, extract) =>
          stage(entry.fileName, entry.uncompressedSize, extract),
        );
      } catch {
        work.signal.throwIfAborted();
        result.issues.push({ path: basename(path), reason: 'invalid' });
      }
    } else {
      for await (const { file, name } of diskFiles(path, basename(path))) {
        const info = lstatSync(file, { throwIfNoEntry: false });
        await stage(name, info?.isFile() ? info.size : -1, (to) =>
          copyFileSync(file, to, constants.COPYFILE_EXCL),
        );
      }
    }
  }
  work.progress({ done, total: done });
  return result;
}

function availablePath(store: LibraryStore, path: string, reserved: Set<string>) {
  const ext = extname(path);
  let candidate = path;
  for (
    let i = 2;
    reserved.has(candidate) || store.hasPath(candidate) || existsSync(join(store.root, candidate));
    i++
  ) {
    candidate = path.slice(0, -ext.length).replace(/_1$/, '') + '_' + i + ext;
  }
  reserved.add(candidate);
  return candidate;
}

function saveAssets(
  store: LibraryStore,
  files: { file: string; asset: z.output<typeof assetInput>; thumb: string; uses?: number }[],
  onSaved?: (ids: readonly number[]) => void,
) {
  const copies: string[] = [];
  try {
    for (const { file, asset } of files) {
      store.file(dirname(asset.path));
      const target = join(store.root, asset.path);
      copyFileSync(file, target, constants.COPYFILE_EXCL);
      copies.push(target);
    }
    const ids = store.upsert(
      files.map(({ asset }) => asset),
      (ids) => {
        for (const [index, id] of ids.entries()) {
          const file = files[index]!;
          if (file.uses) store.setUses(id, file.uses);
          const path = `thumbnails/asset-${id}.png`;
          const target = join(store.root, path);
          copyFileSync(file.thumb, target, constants.COPYFILE_EXCL);
          copies.push(target);
          store.setThumbnail(id, path);
        }
      },
    );
    onSaved?.(ids);
    return ids.length;
  } catch (error) {
    for (const path of copies) rmSync(path, { force: true });
    throw error;
  }
}

export async function approveImports(
  store: LibraryStore,
  input: unknown,
  work: Work,
  onSaved?: (ids: readonly number[]) => void,
): Promise<number> {
  const decisions = z.array(importDecision).max(MAX_ENTRIES).parse(input);
  const staged = new Map(pendingImports(store).map((item) => [item.id, item]));
  const categories = new Map(store.categories().map((category) => [category.id, category]));
  const reserved = new Set<string>();
  const files: Parameters<typeof saveAssets>[1] = [];
  const handled: ImportItem[] = [];
  const findDuplicate = await libraryDuplicates(store, work);
  const hashes = new Map<string, string>();
  store.ensureFolders();
  for (const [index, decision] of decisions.entries()) {
    work.signal.throwIfAborted();
    work.progress({ done: index, total: decisions.length });
    if (index % 100 === 0) await setImmediate();
    const item = staged.get(decision.id);
    if (!item) throw new Error('Staged asset missing or selected twice');
    staged.delete(item.id);
    handled.push(item);
    if (decision.action === 'skip') continue;
    const duplicate =
      item.duplicate ??
      hashes.get(item.hash) ??
      (await findDuplicate(item.hash, statSync(itemPath(store, item)).size));
    if (duplicate && decision.action !== 'keep') {
      saveItem(store, { ...item, duplicate });
      throw new Error('Choose whether to keep or skip duplicates');
    }
    const { edit } = decision;
    const category = categories.get(edit.categoryId);
    const originalKind = kindOf(item.ext);
    if (
      !category ||
      category.root !== categoryRoot(edit.kind) ||
      !(
        edit.kind === originalKind ||
        (originalKind === 'music' && isImportAudio(edit.kind)) ||
        (['image', 'svg'].includes(originalKind ?? '') && edit.kind === 'map')
      )
    )
      throw new Error('Asset does not match its category or file format');
    const names = [];
    for (let node = category; node.parentId; node = categories.get(node.parentId)!)
      names.unshift(node.slug);
    const path = availablePath(
      store,
      category.path +
        '/' +
        [
          edit.kind,
          names[0] ?? category.slug,
          names.slice(1).join('-') || 'general',
          slugify(edit.name) || 'asset',
          '1',
        ].join('_') +
        item.ext,
      reserved,
    );
    const asset = assetInput.parse({
      ...edit,
      path,
      confidence: item.confidence,
      analysis: item.analysis,
      audio: item.audio,
      parts: item.parts,
      importBatch: item.batch,
      review: 'approved',
    });
    files.push({ file: itemPath(store, item), asset, thumb: thumbPath(store, item.id) });
    hashes.set(item.hash, asset.path);
  }
  work.signal.throwIfAborted();
  const count = saveAssets(store, files, onSaved);
  for (const item of handled) {
    rmSync(join(folder(store), item.id + '.import.json'), { force: true });
    rmSync(itemPath(store, item), { force: true });
    rmSync(thumbPath(store, item.id), { force: true });
  }
  work.progress({ done: decisions.length, total: decisions.length });
  return count;
}

const bundle = z.object({
  format: z.literal('VoxMotion library'),
  version: z.literal(1),
  categories: z
    .array(
      z.object({
        path: assetInput.shape.path,
        slug: categorySlug,
        parent: assetInput.shape.path.nullable(),
        vi: categoryLabel,
        en: categoryLabel,
      }),
    )
    .max(MAX_ENTRIES),
  assets: z
    .array(
      z.object({
        asset: assetInput,
        hash: z.string().regex(/^[a-f0-9]{64}$/),
        uses: z.number().int().nonnegative(),
      }),
    )
    .max(MAX_ENTRIES - 1),
});

export async function exportLibraryPackage(store: LibraryStore, destination: string, work: Work) {
  const temp = destination + '.' + randomUUID() + '.tmp';
  const zip = new ZipFile();
  const categories = store.categories().map(({ parentId, ...category }, _, all) => ({
    ...category,
    parent: all.find((value) => value.id === parentId)?.path ?? null,
  }));
  const assets = [];
  try {
    for (const asset of store.assets()) {
      work.signal.throwIfAborted();
      const file = store.file(asset.path);
      if (lstatSync(file).size > MAX_FILE)
        throw new Error('Package asset exceeds size limit: ' + asset.path);
      assets.push({ asset: assetInput.parse(asset), hash: await digest(file), uses: asset.uses });
      zip.addFile(file, 'assets/' + assets.length + extOf(asset.path));
      work.progress({ done: assets.length });
    }
    const manifest = JSON.stringify(
      bundle.parse({ format: 'VoxMotion library', version: 1, categories, assets }),
    );
    if (Buffer.byteLength(manifest) > MAX_FILE)
      throw new Error('Package manifest exceeds size limit');
    zip.addBuffer(Buffer.from(manifest), manifestName);
    const finished = pipeline(zip.outputStream, createWriteStream(temp, { flags: 'wx' }), {
      signal: work.signal,
    });
    zip.end();
    await finished;
    work.signal.throwIfAborted();
    renameSync(temp, destination);
    return assets.length;
  } finally {
    rmSync(temp, { force: true });
  }
}

export async function importLibraryPackage(
  store: LibraryStore,
  zip: string,
  thumbnail: Thumbnail,
  work: Work,
) {
  const scratch = mkdtempSync(join(folder(store), 'package-'));
  const extracted = new Map<string, string>();
  try {
    await visitZip(zip, work, async ({ fileName }, extract) => {
      if (
        extracted.has(fileName) ||
        (fileName !== manifestName && !/^assets\/[1-9][0-9]*\.[a-z0-9]+$/.test(fileName))
      )
        throw new Error('Unexpected package entry: ' + fileName);
      const file = join(scratch, randomUUID() + extOf(fileName));
      await extract(file);
      extracted.set(fileName, file);
      work.progress({ done: extracted.size });
    });
    const manifest = extracted.get(manifestName);
    if (!manifest) throw new Error('VoxMotion package manifest missing');
    const content = bundle.parse(JSON.parse(readFileSync(manifest, 'utf8')));
    if (extracted.size !== content.assets.length + 1)
      throw new Error('Package entry count mismatch');
    const originals = new Map(content.categories.map((category) => [category.path, category]));
    if (originals.size !== content.categories.length) throw new Error('Duplicate package category');
    const previews = [];
    for (const [index, { asset, hash, uses }] of content.assets.entries()) {
      work.signal.throwIfAborted();
      work.progress({ done: index, total: content.assets.length });
      const ext = extOf(asset.path);
      const file = extracted.get('assets/' + (index + 1) + ext);
      const kind = kindOf(ext);
      if (
        !file ||
        (await digest(file)) !== hash ||
        !originals.has(posix.dirname(asset.path)) ||
        !(
          kind === asset.kind ||
          (kind === 'music' && isImportAudio(asset.kind)) ||
          (['svg', 'image'].includes(kind ?? '') && asset.kind === 'map') ||
          (ext === '.json' && asset.kind === 'text-style')
        )
      )
        throw new Error('Invalid package asset: ' + asset.path);
      const thumb = file + '.preview.png';
      writeFileSync(thumb, (await checkedPreview(file, asset.kind, thumbnail)).png);
      previews.push({ file, thumb, asset, uses });
    }
    const categories = new Map(store.categories().map((category) => [category.path, category]));
    const ordered = [...content.categories].sort(
      (a, b) => a.path.split('/').length - b.path.split('/').length,
    );
    const roots = new Map(
      [...categories.values()]
        .filter((category) => category.parentId === null)
        .map((category) => [category.path, category.root]),
    );
    for (const item of ordered) {
      if (
        item.parent === null
          ? !roots.has(item.path)
          : !roots.has(item.parent) || item.path !== item.parent + '/' + item.slug
      )
        throw new Error('Invalid category path: ' + item.path);
      if (item.parent !== null) roots.set(item.path, roots.get(item.parent)!);
    }
    for (const { asset } of previews)
      if (roots.get(posix.dirname(asset.path)) !== categoryRoot(asset.kind))
        throw new Error('Invalid asset category: ' + asset.path);
    work.signal.throwIfAborted();
    store.ensureFolders();
    for (const category of ordered) {
      const existing = categories.get(category.path);
      if (!category.parent || (existing?.vi === category.vi && existing?.en === category.en))
        continue;
      const parent = categories.get(category.parent)!;
      categories.set(
        category.path,
        store.editCategory({ ...category, id: existing?.id, parentId: parent.id }),
      );
    }
    const reserved = new Set<string>();
    const files = previews.map((entry) => ({
      ...entry,
      asset: {
        ...entry.asset,
        path: availablePath(store, entry.asset.path, reserved),
        categoryId: categories.get(posix.dirname(entry.asset.path))!.id,
      },
    }));
    const count = saveAssets(store, files);
    work.progress({ done: count, total: count });
    return count;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
