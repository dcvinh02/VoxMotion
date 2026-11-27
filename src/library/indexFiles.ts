import { setImmediate } from 'node:timers/promises';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { LibraryAsset } from '@core/library';
import { inspectFont } from '../main/typographyLibrary';
import { textStyleSchema } from '@core/textStyles';
import type { LibraryStore } from './store';

const AUDIO = new Set(['.wav', '.mp3', '.m4a', '.aac', '.ogg', '.flac']);
const IMAGES = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);
const FONTS = new Set(['.ttf', '.otf', '.woff', '.woff2']);

export async function indexLibraryFiles(store: LibraryStore): Promise<number> {
  let scanned = 0;
  const batch = [];
  let total = 0;
  for (const category of store.categories()) {
    if (!existsSync(join(store.root, category.path))) continue;
    const dir = store.file(category.path);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (++scanned % 256 === 0) await setImmediate();
      if (!entry.isFile() || /[\\:]/u.test(entry.name)) continue;
      const ext = extname(entry.name).toLowerCase();
      const path = `${category.path}/${entry.name}`;
      let kind: LibraryAsset['kind'] | undefined;
      if (category.root === 'images' && IMAGES.has(ext)) kind = ext === '.svg' ? 'svg' : 'image';
      if (category.root === 'maps' && IMAGES.has(ext)) kind = 'map';
      if (
        AUDIO.has(ext) &&
        (category.root === 'music' ||
          category.root === 'sfx' ||
          category.root === 'ambience' ||
          category.root === 'voice')
      )
        kind = category.root;
      if (category.root === 'fonts' && FONTS.has(ext)) kind = 'font';
      if (category.root === 'text-styles' && ext === '.json') kind = 'text-style';
      if (!kind || store.hasPath(path)) continue;
      let name = basename(entry.name, extname(entry.name));
      try {
        if (kind === 'font') name = inspectFont(store.file(path)).font.name;
        if (kind === 'text-style')
          name = textStyleSchema.parse(JSON.parse(readFileSync(store.file(path), 'utf8'))).name;
      } catch {
        continue;
      }
      batch.push({
        path,
        kind,
        categoryId: category.id,
        name: (name.trim() || entry.name).slice(0, 200),
        review: 'pending',
      });
      total++;
      if (batch.length === 512) {
        store.upsert(batch);
        batch.length = 0;
      }
    }
  }
  if (batch.length) store.upsert(batch);
  return total;
}
