import { existsSync, lstatSync, mkdirSync, realpathSync, renameSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import {
  assetInput,
  categoryEdit,
  libraryQuery,
  libraryChange,
  type LibraryOverview,
  reviewState,
  type LibraryAsset,
  type LibraryCategory,
  type LibraryQuery,
  type LibrarySearch,
} from '@core/library';
import { categoryRoot } from '@core/libraryImport';
import { searchText } from '../logging/events';
import { CATEGORIES } from './categories';

const SYNONYMS = [
  ['mèo', 'cat', 'feline'],
  ['chó', 'dog', 'canine'],
  ['người', 'people', 'person', 'human'],
  ['xe hơi', 'ô tô', 'car', 'automobile'],
  ['máy bay', 'airplane', 'aircraft'],
  ['tàu hỏa', 'train'],
  ['cây', 'tree'],
  ['rừng', 'forest', 'woods'],
  ['biển', 'ocean', 'sea'],
  ['núi', 'mountain'],
  ['tiền', 'money', 'cash'],
  ['nhà', 'house', 'home'],
  ['đồ thị', 'biểu đồ', 'chart', 'graph'],
  ['mũi tên', 'arrow'],
  ['bản đồ', 'map'],
  ['nhạc nền', 'background music', 'soundtrack'],
  ['giấy', 'paper'],
  ['chuyển cảnh', 'whoosh', 'swoosh'],
  ['va chạm', 'impact', 'hit'],
  ['tiếng bấm', 'click', 'tap'],
  ['sóng âm', 'waveform'],
  ['êm dịu', 'calm', 'relaxing'],
];

const words = (input: string) => searchText(input).match(/[\p{L}\p{N}]+/gu) ?? [];

function indexedText(asset: Pick<LibraryAsset, 'name' | 'description' | 'labels'>): string {
  const text = [asset.name, asset.description, ...asset.labels.vi, ...asset.labels.en].join(' ');
  const body = words(text).join(' ');
  const original = ` ${(
    text
      .normalize('NFC')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).join(' ')} `;
  const folded = ` ${body} `;
  const aliases = SYNONYMS.flatMap((group, index) =>
    group.some(
      (term) =>
        original.includes(` ${term} `) ||
        (searchText(term) !== term && folded.includes(` ${searchText(term)} `)),
    )
      ? [`voxalias${index}`, ...group.map(searchText)]
      : [],
  );
  return [body, ...aliases].join(' ');
}

type Row = {
  id: number;
  path: string;
  category_id: number;
  meta: string;
  review: LibraryAsset['review'];
  thumbnail: string | null;
  visited?: number | null;
  uses: number;
};

function assetFrom(row: Row): LibraryAsset {
  return {
    ...JSON.parse(row.meta),
    id: row.id,
    path: row.path,
    categoryId: row.category_id,
    review: row.review,
    thumbnail: row.thumbnail,
    uses: row.uses,
    ...(row.visited == null ? {} : { visited: row.visited }),
  };
}

export class LibraryStore {
  private readonly db: DatabaseSync;
  readonly root: string;

  constructor(dataDir: string) {
    this.root = realpathSync(join(dataDir, 'library'));
    this.db = new DatabaseSync(join(this.root, 'library.db'));
    try {
      this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
      this.migrate();
      this.recoverMove();
      this.recoverAssetMoves();
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  close(): void {
    this.db.close();
  }

  private transaction<T>(run: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = run();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private migrate(): void {
    const version = (this.db.prepare('PRAGMA user_version').get() as { user_version: number })
      .user_version;
    if (version === 4) return;
    if (version === 3) {
      this.transaction(() =>
        this.db.exec(`
        CREATE TABLE asset_moves (id INTEGER PRIMARY KEY, old_path TEXT NOT NULL, new_path TEXT NOT NULL);
        PRAGMA user_version = 4;
      `),
      );
      return;
    }
    if (version === 2) {
      this.transaction(() =>
        this.db.exec(`
        ALTER TABLE assets ADD COLUMN trashed INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE assets ADD COLUMN visited INTEGER;
        CREATE INDEX assets_browse ON assets(trashed,kind,id);
        CREATE TABLE asset_collections (
          asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
          name TEXT NOT NULL, PRIMARY KEY(asset_id,name)
        ) WITHOUT ROWID;
        PRAGMA user_version = 3;
      `),
      );
      this.migrate();
      return;
    }
    if (version === 1) {
      this.transaction(() =>
        this.db.exec(`
        INSERT INTO categories(parent_id,slug,vi,en,path,root) VALUES(NULL,'voice','Giọng nói','Voice','audio/voice','voice');
        PRAGMA user_version = 2;
      `),
      );
      this.migrate();
      return;
    }
    if (version !== 0) throw new Error('Unsupported library database version');
    this.transaction(() => {
      this.db.exec(`
        CREATE TABLE categories (
          id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES categories(id), slug TEXT NOT NULL,
          vi TEXT NOT NULL, en TEXT NOT NULL, path TEXT NOT NULL UNIQUE, root TEXT NOT NULL
        );
        CREATE INDEX categories_parent ON categories(parent_id);
        CREATE TABLE assets (
          id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, category_id INTEGER NOT NULL REFERENCES categories(id),
          kind TEXT NOT NULL, meta TEXT NOT NULL, review TEXT NOT NULL, thumbnail TEXT, uses INTEGER NOT NULL DEFAULT 0,
          search_text TEXT NOT NULL, embedding BLOB, embedding_model TEXT
        );
        CREATE INDEX assets_category ON assets(category_id,review,id);
        CREATE INDEX assets_review ON assets(review,id);
        CREATE TABLE asset_labels (
          asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE, key TEXT NOT NULL, label TEXT NOT NULL,
          PRIMARY KEY(asset_id,key)
        ) WITHOUT ROWID;
        CREATE INDEX asset_label_key ON asset_labels(key,asset_id);
        CREATE VIRTUAL TABLE assets_fts USING fts5(search_text, content='assets', content_rowid='id',
          tokenize='unicode61 remove_diacritics 2', prefix='2 3');
        CREATE TRIGGER assets_ai AFTER INSERT ON assets BEGIN
          INSERT INTO assets_fts(rowid,search_text) VALUES(new.id,new.search_text);
        END;
        CREATE TRIGGER assets_ad AFTER DELETE ON assets BEGIN
          INSERT INTO assets_fts(assets_fts,rowid,search_text) VALUES('delete',old.id,old.search_text);
        END;
        CREATE TRIGGER assets_au AFTER UPDATE OF search_text ON assets BEGIN
          INSERT INTO assets_fts(assets_fts,rowid,search_text) VALUES('delete',old.id,old.search_text);
          INSERT INTO assets_fts(rowid,search_text) VALUES(new.id,new.search_text);
        END;
        CREATE TABLE category_move (id INTEGER PRIMARY KEY CHECK(id=1), old_path TEXT NOT NULL, new_path TEXT NOT NULL);
        PRAGMA user_version = 2;
      `);
      const add = this.db.prepare(
        'INSERT INTO categories(parent_id,slug,vi,en,path,root) VALUES(?,?,?,?,?,?)',
      );
      for (const [root, path, vi, en, children] of CATEGORIES) {
        const id = Number(add.run(null, root, vi, en, path, root).lastInsertRowid);
        for (const [slug, childVi, childEn] of children ?? []) {
          add.run(id, slug, childVi, childEn, `${path}/${slug}`, root);
        }
      }
    });
    this.migrate();
  }

  categories(): LibraryCategory[] {
    return this.db
      .prepare('SELECT id,parent_id AS parentId,slug,vi,en,path,root FROM categories ORDER BY id')
      .all() as LibraryCategory[];
  }

  ensureFolders(): void {
    for (const { path } of this.categories()) this.ensureFolder(path);
  }

  private category(id: number): LibraryCategory {
    const category = this.db
      .prepare('SELECT id,parent_id AS parentId,slug,vi,en,path,root FROM categories WHERE id=?')
      .get(id) as LibraryCategory | undefined;
    if (!category) throw new Error('Category not found');
    return category;
  }

  file(path: string): string {
    const candidate = resolve(this.root, path);
    if (
      !candidate.startsWith(this.root + sep) ||
      !realpathSync(candidate).startsWith(this.root + sep)
    ) {
      throw new Error('Path escapes library');
    }
    return candidate;
  }

  private recoverMove(): void {
    const move = this.db.prepare('SELECT old_path,new_path FROM category_move WHERE id=1').get() as
      { old_path: string; new_path: string } | undefined;
    if (!move) return;
    const old = join(this.root, move.old_path);
    const newer = join(this.root, move.new_path);
    this.file(dirname(move.old_path));
    this.file(dirname(move.new_path));
    if (existsSync(newer)) {
      if (existsSync(old)) throw new Error('Both category move paths exist');
      this.file(move.new_path);
      renameSync(newer, old);
    }
    this.db.prepare('DELETE FROM category_move WHERE id=1').run();
  }

  editCategory(input: unknown): LibraryCategory {
    const edit = categoryEdit.parse(input);
    const parent = this.category(edit.parentId);
    const path = `${parent.path}/${edit.slug}`;
    const absolute = join(this.root, path);
    if (edit.id === undefined) {
      this.ensureFolder(parent.path);
      if (existsSync(absolute)) this.file(path);
      mkdirSync(absolute, { recursive: true });
      const result = this.db
        .prepare('INSERT INTO categories(parent_id,slug,vi,en,path,root) VALUES(?,?,?,?,?,?)')
        .run(parent.id, edit.slug, edit.vi, edit.en, path, parent.root);
      return this.category(Number(result.lastInsertRowid));
    }
    const old = this.category(edit.id);
    if (
      old.parentId === null ||
      old.root !== parent.root ||
      parent.path === old.path ||
      parent.path.startsWith(old.path + '/')
    )
      throw new Error('Invalid category destination');
    const update = () => {
      this.db
        .prepare('UPDATE categories SET parent_id=?,slug=?,vi=?,en=? WHERE id=?')
        .run(parent.id, edit.slug, edit.vi, edit.en, old.id);
      if (path !== old.path) {
        this.db
          .prepare(
            'UPDATE categories SET path=?||substr(path,?) WHERE path=? OR (path>=? AND path<?)',
          )
          .run(path, old.path.length + 1, old.path, old.path + '/', old.path + '0');
        this.db
          .prepare('UPDATE assets SET path=?||substr(path,?) WHERE path>=? AND path<?')
          .run(path, old.path.length + 1, old.path + '/', old.path + '0');
      }
      this.db.prepare('DELETE FROM category_move WHERE id=1').run();
    };
    if (path === old.path) this.transaction(update);
    else {
      if (
        existsSync(absolute) ||
        this.db.prepare('SELECT 1 FROM categories WHERE path=?').get(path)
      )
        throw new Error('Category already exists');
      this.ensureFolder(old.path);
      this.ensureFolder(parent.path);
      this.db.prepare('INSERT INTO category_move VALUES(1,?,?)').run(old.path, path);
      try {
        renameSync(this.file(old.path), absolute);
        this.transaction(update);
      } catch (error) {
        this.recoverMove();
        throw error;
      }
    }
    return this.category(old.id);
  }

  private ensureFolder(path: string): void {
    for (const [i] of path.split('/').entries()) {
      const part = path
        .split('/')
        .slice(0, i + 1)
        .join('/');
      const full = join(this.root, part);
      if (!existsSync(full)) mkdirSync(full);
      if (lstatSync(full).isSymbolicLink() || !lstatSync(full).isDirectory())
        throw new Error('Invalid category directory');
    }
  }

  upsert(inputs: readonly unknown[], finalize?: (ids: readonly number[]) => void): number[] {
    const ids: number[] = [];
    const categoryCache = new Map<number, LibraryCategory>();
    const put = this.db.prepare(`
      INSERT INTO assets(path,category_id,kind,meta,review,search_text) VALUES(?,?,?,?,?,?)
      ON CONFLICT(path) DO UPDATE SET kind=excluded.kind,category_id=excluded.category_id,
        meta=excluded.meta, review=excluded.review,search_text=excluded.search_text,
        embedding=NULL,embedding_model=NULL
      RETURNING id
    `);
    const clear = this.db.prepare('DELETE FROM asset_labels WHERE asset_id=?');
    const label = this.db.prepare('INSERT OR IGNORE INTO asset_labels VALUES(?,?,?)');
    this.transaction(() => {
      for (const input of inputs) {
        const asset = assetInput.parse(input);
        const category = categoryCache.get(asset.categoryId) ?? this.category(asset.categoryId);
        categoryCache.set(asset.categoryId, category);
        const expected =
          category.root === 'images'
            ? ['image', 'svg']
            : category.root === 'maps'
              ? ['map']
              : [
                  category.root === 'fonts'
                    ? 'font'
                    : category.root === 'text-styles'
                      ? 'text-style'
                      : category.root,
                ];
        if (
          !expected.includes(asset.kind) ||
          dirname(asset.path).replaceAll('\\', '/') !== category.path
        )
          throw new Error('Asset does not match its category');
        const result = put.get(
          asset.path,
          asset.categoryId,
          asset.kind,
          JSON.stringify(asset),
          asset.review,
          indexedText(asset),
        ) as { id: number };
        ids.push(result.id);
        clear.run(result.id);
        for (const value of [...asset.labels.vi, ...asset.labels.en])
          label.run(result.id, words(value).join(' '), value);
      }
      finalize?.(ids);
    });
    return ids;
  }

  *assets(kind?: LibraryAsset['kind']): IterableIterator<LibraryAsset> {
    const rows = kind
      ? this.db.prepare('SELECT * FROM assets WHERE trashed=0 AND kind=? ORDER BY id').iterate(kind)
      : this.db.prepare('SELECT * FROM assets WHERE trashed=0 ORDER BY id').iterate();
    for (const row of rows) yield assetFrom(row as Row);
  }

  setUses(id: number, uses: number): void {
    this.db.prepare('UPDATE assets SET uses=? WHERE id=?').run(uses, id);
  }

  hasPath(path: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM assets WHERE path=?').get(path);
  }

  get(id: number): LibraryAsset {
    const row = this.db.prepare('SELECT * FROM assets WHERE id=?').get(id) as Row | undefined;
    if (!row) throw new Error('Asset not found');
    return assetFrom(row);
  }

  approve(id: number, value: unknown): void {
    const review = reviewState.parse(value);
    this.db.prepare('UPDATE assets SET review=? WHERE id=?').run(review, id);
  }

  setThumbnail(id: number, path: string): void {
    this.db.prepare('UPDATE assets SET thumbnail=? WHERE id=?').run(path, id);
  }

  overview(): LibraryOverview {
    const categories = this.categories();
    const counts: Record<number, number> = {};
    const rows = this.db
      .prepare(
        'SELECT category_id AS id,count(*) AS n FROM assets WHERE trashed=0 GROUP BY category_id',
      )
      .all() as { id: number; n: number }[];
    const parents = new Map(categories.map(({ id, parentId }) => [id, parentId]));
    for (const row of rows)
      for (let id: number | null | undefined = row.id; id != null; id = parents.get(id))
        counts[id] = (counts[id] ?? 0) + row.n;
    const values = (sql: string) =>
      this.db
        .prepare(sql)
        .all()
        .map(({ value }) => String(value));
    return {
      counts,
      collections: values('SELECT DISTINCT name AS value FROM asset_collections ORDER BY name'),
      sources: values(
        "SELECT DISTINCT json_extract(meta,'$.source') AS value FROM assets WHERE trashed=0 AND value<>'' ORDER BY value LIMIT 100",
      ),
      colors: values(
        "SELECT DISTINCT json_extract(meta,'$.analysis.dominant') AS value FROM assets WHERE trashed=0 AND value<>'' ORDER BY value LIMIT 100",
      ),
      moods: values(
        "SELECT DISTINCT json_extract(meta,'$.audio.mood') AS value FROM assets WHERE trashed=0 AND value<>'' ORDER BY value LIMIT 100",
      ),
    };
  }

  private recoverAssetMoves() {
    const rows = this.db
      .prepare('SELECT id,old_path,new_path FROM asset_moves ORDER BY id DESC')
      .all() as { id: number; old_path: string; new_path: string }[];
    for (const { id, old_path, new_path } of rows) {
      const old = join(this.root, old_path);
      if (this.get(id).path === old_path && existsSync(join(this.root, new_path))) {
        this.file(dirname(old_path));
        if (existsSync(old)) throw new Error('Both asset move paths exist');
        renameSync(this.file(new_path), old);
      }
      this.db.prepare('DELETE FROM asset_moves WHERE id=?').run(id);
    }
  }

  change(input: unknown): void {
    const change = libraryChange.parse(input);
    const ids = [...new Set(change.ids)];
    const target = change.categoryId ? this.category(change.categoryId) : undefined;
    if (target) this.ensureFolder(target.path);
    const assets = ids.map((id) => this.get(id));
    const moves = new Map<number, string>();
    if (target) {
      const used = new Set<string>();
      for (const asset of assets) {
        if (categoryRoot(asset.kind) !== target.root) throw new Error('Incompatible category');
        if (asset.categoryId === target.id) continue;
        const path = target.path + '/' + basename(asset.path);
        this.file(asset.path);
        if (used.has(path) || existsSync(join(this.root, path)) || this.hasPath(path))
          throw new Error('Destination already exists');
        used.add(path);
        moves.set(asset.id, path);
      }
      if (moves.size)
        this.transaction(() => {
          const journal = this.db.prepare('INSERT INTO asset_moves VALUES(?,?,?)');
          for (const asset of assets)
            if (moves.has(asset.id)) journal.run(asset.id, asset.path, moves.get(asset.id)!);
        });
    }
    try {
      this.transaction(() => {
        for (const asset of assets) {
          const { id } = asset;
          const path = moves.get(id);
          if (path && target) {
            renameSync(this.file(asset.path), join(this.root, path));
            asset.path = path;
            asset.categoryId = target.id;
          }
          if (change.labels) asset.labels = change.labels;
          if (change.tags) asset.labels.vi = [...new Set([...asset.labels.vi, ...change.tags])];
          if (change.license !== undefined) asset.license = change.license;
          if (target || change.labels || change.tags || change.license !== undefined) {
            const meta = assetInput.parse(asset);
            this.db
              .prepare(
                'UPDATE assets SET path=?, category_id=?, meta=?, search_text=?, embedding=NULL, embedding_model=NULL WHERE id=?',
              )
              .run(meta.path, meta.categoryId, JSON.stringify(meta), indexedText(meta), id);
            const add = this.db.prepare('INSERT OR IGNORE INTO asset_labels VALUES(?,?,?)');
            if (change.labels) this.db.prepare('DELETE FROM asset_labels WHERE asset_id=?').run(id);
            for (const value of [...meta.labels.vi, ...meta.labels.en])
              add.run(id, words(value).join(' '), value);
          }
          if (change.trash !== undefined)
            this.db.prepare('UPDATE assets SET trashed=? WHERE id=?').run(Number(change.trash), id);
          if (change.visit)
            this.db.prepare('UPDATE assets SET visited=? WHERE id=?').run(Date.now(), id);
          if (change.collection)
            this.db
              .prepare(
                change.removeFromCollection
                  ? 'DELETE FROM asset_collections WHERE asset_id=? AND name=?'
                  : 'INSERT OR IGNORE INTO asset_collections VALUES(?,?)',
              )
              .run(id, change.collection);
        }
        if (moves.size) this.db.exec('DELETE FROM asset_moves');
      });
    } catch (error) {
      if (moves.size) this.recoverAssetMoves();
      throw error;
    }
  }

  search(input: LibraryQuery, mode: 'AND' | 'OR' = 'AND'): LibrarySearchResult {
    const query = libraryQuery.parse(input);
    const original = query.text.trim().normalize('NFC').toLowerCase();
    const alias = SYNONYMS.findIndex((group) =>
      group.some((term) => term === original || searchText(term) === original),
    );
    const terms = alias >= 0 ? [`voxalias${alias}`] : [...new Set(words(query.text))].slice(0, 12);
    if (query.text.trim() && !terms.length)
      return { items: [], more: false, ...(query.count ? { total: 0 } : {}) };
    const filters: string[] = ['a.trashed=?'];
    const args: SQLInputValue[] = [Number(!!query.trash)];
    if (query.kinds?.length) {
      filters.push('a.kind IN (' + query.kinds.map(() => '?').join(',') + ')');
      args.push(...query.kinds);
    }
    for (const [key, value] of [
      ['source', query.source],
      ['analysis.dominant', query.color?.toLowerCase()],
      ['audio.mood', query.mood],
    ]) {
      if (key && value) {
        filters.push('json_extract(a.meta, ?) = ?');
        args.push('$.' + key, value);
      }
    }
    if (query.collection) {
      filters.push('a.id IN (SELECT asset_id FROM asset_collections WHERE name=?)');
      args.push(query.collection);
    }
    if (query.duration)
      filters.push(
        {
          short: "json_extract(a.meta,'$.audio.duration') < 10",
          medium: "json_extract(a.meta,'$.audio.duration') BETWEEN 10 AND 60",
          long: "json_extract(a.meta,'$.audio.duration') > 60",
        }[query.duration],
      );
    if (query.tempo)
      filters.push(
        query.tempo === 'slow'
          ? "json_extract(a.meta,'$.audio.bpm') < 115"
          : "json_extract(a.meta,'$.audio.bpm') >= 115",
      );
    if (query.sort === 'recent') filters.push('a.visited IS NOT NULL');
    if (terms.length) {
      filters.push('assets_fts MATCH ?');
      args.push(terms.map((term) => `"${term}"${alias >= 0 ? '' : '*'}`).join(` ${mode} `));
    }
    if (query.categoryId !== undefined) {
      const category = this.category(query.categoryId);
      filters.push(
        'category_id IN (SELECT id FROM categories WHERE path=? OR (path>=? AND path<?))',
      );
      args.push(category.path, category.path + '/', category.path + '0');
    }
    if (query.review) {
      filters.push('a.review=?');
      args.push(query.review);
    }
    for (const label of query.labels) {
      filters.push('a.id IN (SELECT asset_id FROM asset_labels WHERE key=?)');
      args.push(words(label).join(' '));
    }
    const from = terms.length ? 'assets_fts JOIN assets a ON a.id=assets_fts.rowid' : 'assets a';
    const where = `FROM ${from} WHERE ${filters.join(' AND ')}`;
    const order = {
      relevance: terms.length ? 'assets_fts.rank, a.id' : 'a.id DESC',
      newest: 'a.id DESC',
      name: "json_extract(a.meta,'$.name') COLLATE NOCASE, a.id",
      duration: "json_extract(a.meta,'$.audio.duration') DESC, a.id",
      recent: 'a.visited DESC, a.id DESC',
    }[query.sort ?? 'relevance'];
    const rows = this.db
      .prepare(`SELECT a.* ${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .all(...args, query.limit + 1, query.offset) as Row[];
    const total = query.count
      ? Number(this.db.prepare(`SELECT count(*) AS n ${where}`).get(...args)?.n)
      : undefined;
    return {
      items: rows.slice(0, query.limit).map(assetFrom),
      more: rows.length > query.limit,
      ...(total !== undefined ? { total } : {}),
    };
  }

  embedding(id: number, model: string): Float32Array | undefined {
    const row = this.db
      .prepare('SELECT embedding FROM assets WHERE id=? AND embedding_model=?')
      .get(id, model);
    if (!(row?.embedding instanceof Uint8Array)) return;
    return new Float32Array(Uint8Array.from(row.embedding).buffer);
  }

  setEmbedding(asset: LibraryAsset, model: string, vector: Float32Array): void {
    this.db
      .prepare('UPDATE assets SET embedding=?,embedding_model=? WHERE id=? AND search_text=?')
      .run(vector, model, asset.id, indexedText(asset));
  }

  summary(maxChars = 1800): string {
    const limit = Math.max(0, Math.min(10000, Math.floor(maxChars)));
    const categories = this.db
      .prepare(
        `
      SELECT c.id,c.slug,c.vi,c.en,count(*) AS total FROM assets a JOIN categories c ON a.category_id=c.id
      WHERE a.review='approved' AND a.trashed=0 GROUP BY c.id ORDER BY total DESC,c.id LIMIT 40
    `,
      )
      .all() as { id: number; slug: string; vi: string; en: string; total: number }[];
    const total = this.db
      .prepare("SELECT count(*) AS n FROM assets WHERE review='approved' AND trashed=0")
      .get()!.n;
    const lines: string[] = [`Approved assets / Tài nguyên đã duyệt: ${total}`];
    const tags = this.db.prepare(`
      SELECT min(l.label) AS label FROM assets a JOIN asset_labels l ON a.id=l.asset_id
      WHERE a.category_id=? AND a.review='approved' AND a.trashed=0 GROUP BY l.key ORDER BY count(*) DESC,l.key LIMIT 4
    `);
    for (const c of categories) {
      const labels = tags
        .all(c.id)
        .map((row) => row.label)
        .join(', ');
      const line = `[${c.slug}] ${c.vi} / ${c.en}: ${c.total}${labels ? ` · ${labels}` : ''}`;
      if (lines.join('\n').length + line.length + 1 > limit) break;
      lines.push(line);
    }
    return lines.join('\n').slice(0, limit);
  }

  candidates(input: LibraryQuery) {
    const query = { ...input, review: 'approved' as const, offset: 0, limit: 12 };
    const exact = this.search(query);
    return exact.items.length ? exact : this.search(query, 'OR');
  }
}

type LibrarySearchResult = LibrarySearch;
