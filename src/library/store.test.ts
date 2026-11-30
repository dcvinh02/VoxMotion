import { DatabaseSync } from 'node:sqlite';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { LibraryStore } from './store';

it('searches 50,000 assets with accent folding, synonyms, subtree and normalized tags in under 200 ms', () => {
  const home = mkdtempSync(join(tmpdir(), 'vox-library-'));
  mkdirSync(join(home, 'library'));
  const store = new LibraryStore(home);
  try {
    const animals = store.categories().find(({ slug }) => slug === 'animals')!;
    const root = store.categories().find(({ slug }) => slug === 'images')!;
    const nature = store.categories().find(({ slug }) => slug === 'nature')!;
    store.upsert(
      Array.from({ length: 50_000 }, (_, index) => ({
        path: `${index % 2 ? animals.path : nature.path}/asset-${index}.png`,
        categoryId: index % 2 ? animals.id : nature.id,
        kind: 'image',
        name: index % 2 ? `Mèo giấy lớp ${index}` : `Rừng giấy lớp ${index}`,
        description: 'Minh họa cắt giấy',
        labels: { vi: [index % 2 ? 'Động vật' : 'Thiên nhiên'], en: [] },
        review: 'approved',
      })),
    );
    let worst = 0;
    for (const text of ['mèo', 'meo', 'cat', 'feline', 'forest', 'giấy']) {
      const start = performance.now();
      const page = store.search({ text, categoryId: root.id, limit: 24 });
      const elapsed = performance.now() - start;
      worst = Math.max(worst, elapsed);
      expect(elapsed, text).toBeLessThan(200);
      expect(page.items).toHaveLength(24);
      expect(page.more).toBe(true);
    }
    process.stdout.write(
      `Library benchmark: worst of 6 searches at 50,000 assets = ${worst.toFixed(1)} ms\n`,
    );
    expect(
      store.search({ text: 'cat', labels: ['dong vat'], categoryId: animals.id }).items,
    ).toHaveLength(24);
    expect(store.search({ text: 'cat', categoryId: nature.id }).items).toEqual([]);
    const suggestionStart = performance.now();
    const suggestions = store.candidates({ text: 'forest', kinds: ['image'] }).items;
    expect(performance.now() - suggestionStart).toBeLessThan(300);
    expect(suggestions).toHaveLength(12);
    expect(suggestions.every((item) => item.categoryId === nature.id)).toBe(true);
    expect(store.summary(180)).toContain('50000');
    expect(store.summary(180).length).toBeLessThanOrEqual(180);
  } finally {
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
}, 20000);

it('moves a category subtree and its asset paths, and rejects invalid or colliding destinations', () => {
  const home = mkdtempSync(join(tmpdir(), 'vox-library-'));
  mkdirSync(join(home, 'library'));
  const store = new LibraryStore(home);
  try {
    const people = store
      .categories()
      .find(({ slug, root }) => slug === 'people' && root === 'images')!;
    const nature = store
      .categories()
      .find(({ slug, root }) => slug === 'nature' && root === 'images')!;
    const child = store.editCategory({
      parentId: people.id,
      slug: 'portraits',
      vi: 'Chân dung',
      en: 'Portraits',
    });
    const path = `${child.path}/person.svg`;
    writeFileSync(join(store.root, path), '<svg/>');
    store.upsert([{ path, categoryId: child.id, kind: 'svg', name: 'Chân dung' }]);
    expect(() =>
      store.editCategory({
        id: people.id,
        parentId: child.id,
        slug: 'invalid',
        vi: 'Sai',
        en: 'Invalid',
      }),
    ).toThrow();
    store.editCategory({
      id: people.id,
      parentId: nature.id,
      slug: 'characters',
      vi: 'Nhân vật',
      en: 'Characters',
    });
    expect(existsSync(join(store.root, path))).toBe(false);
    const asset = store.search({ categoryId: nature.id, text: 'chan dung' }).items[0]!;
    expect(asset.path).toBe('images/nature/characters/portraits/person.svg');
    expect(readFileSync(store.file(asset.path), 'utf8')).toBe('<svg/>');
    expect(store.candidates({ text: 'chan dung' }).items).toHaveLength(0);
    store.approve(asset.id, 'approved');
    expect(store.candidates({ text: 'chan dung' }).items).toHaveLength(1);
  } finally {
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});

it('recovers a folder move interrupted before committing its database paths', () => {
  const home = mkdtempSync(join(tmpdir(), 'vox-library-recovery-'));
  mkdirSync(join(home, 'library'));
  try {
    const created = new LibraryStore(home);
    created.ensureFolders();
    created.close();
    const root = join(home, 'library');
    const db = new DatabaseSync(join(root, 'library.db'));
    db.prepare('INSERT INTO category_move VALUES(1,?,?)').run(
      'images/people',
      'images/interrupted',
    );
    db.close();
    writeFileSync(join(root, 'images/people/subject.svg'), '<svg/>');
    renameSync(join(root, 'images/people'), join(root, 'images/interrupted'));
    const recovered = new LibraryStore(home);
    try {
      expect(readFileSync(recovered.file('images/people/subject.svg'), 'utf8')).toBe('<svg/>');
      expect(existsSync(join(root, 'images/interrupted'))).toBe(false);
    } finally {
      recovered.close();
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

it('filters browse results and persists metadata, collection, reclassification and reversible trash', () => {
  const home = mkdtempSync(join(tmpdir(), 'vox-library-browse-'));
  mkdirSync(join(home, 'library'));
  const store = new LibraryStore(home);
  try {
    store.ensureFolders();
    const categories = store.categories();
    const origin = categories.find(({ slug }) => slug === 'animals')!;
    const dest = categories.find(({ slug }) => slug === 'people')!;
    const path = origin.path + '/cat.svg';
    writeFileSync(join(store.root, path), '<svg/>');
    const [id] = store.upsert([
      {
        path,
        categoryId: origin.id,
        name: 'Mèo',
        kind: 'svg',
        source: 'NASA',
        review: 'approved',
        labels: { vi: ['Cũ'], en: [] },
        analysis: {
          width: 10,
          height: 10,
          transparency: 0,
          dominant: '#dd0000',
          visual: 'icon',
          maskAttempted: false,
          photoStyle: 'pasted',
        },
      },
    ]);
    expect(
      store.search({ kinds: ['svg'], source: 'NASA', color: '#DD0000', count: true }).total,
    ).toBe(1);
    expect(store.search({ kinds: ['music'], count: true }).total).toBe(0);
    expect(store.overview()).toMatchObject({
      colors: ['#dd0000'],
      counts: { [origin.id]: 1, [origin.parentId!]: 1 },
    });
    store.change({
      ids: [id!],
      labels: { vi: ['Mới'], en: ['Cat'] },
      license: 'CC0',
      collection: 'Favorites',
      visit: true,
    });
    expect(store.search({ labels: ['cu'], count: true }).total).toBe(0);
    expect(
      store.search({
        text: 'meo',
        labels: ['moi'],
        collection: 'Favorites',
        sort: 'recent',
        count: true,
      }),
    ).toMatchObject({
      total: 1,
      items: [{ id, license: 'CC0' }],
    });
    store.change({ ids: [id!], categoryId: dest.id, tags: ['Giấy'] });
    expect(store.get(id!).path).toBe(dest.path + '/cat.svg');
    expect(existsSync(join(store.root, path))).toBe(false);
    expect(readFileSync(store.file(store.get(id!).path), 'utf8')).toBe('<svg/>');
    store.change({ ids: [id!], trash: true });
    expect(store.search({ text: 'cat', count: true }).total).toBe(0);
    expect(store.search({ trash: true, count: true }).total).toBe(1);
    store.change({ ids: [id!], trash: false });
    expect(store.search({ labels: ['giay'], count: true }).total).toBe(1);
  } finally {
    store.close();
    rmSync(home, { recursive: true, force: true });
  }
});
