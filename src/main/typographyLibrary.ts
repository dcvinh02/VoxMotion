import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, extname, join } from 'node:path';
import { create } from 'fontkit';
import { LibraryStore } from '../library/store';
import {
  FONT_EXTENSIONS,
  FONT_ID,
  VI_FONT_CHARS,
  textStyleSchema,
  type FontImportReport,
  type LocalFont,
  type SavedTextStyle,
  type TypographyLibrary,
} from '@core/textStyles';

const MAX_FONT_BYTES = 24 * 1024 * 1024;
const fontFiles = (dir: string) => join(dir, 'library', 'fonts');
const styleFiles = (dir: string) => join(dir, 'library', 'text-styles');

function atomicWrite(path: string, value: Buffer | string) {
  const tmp = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(tmp, value);
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
}

function jsonFiles<T>(dir: string, parse: (raw: unknown, id: string) => T): T[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const id = basename(entry.name, '.json');
    if (!entry.isFile() || !entry.name.endsWith('.json') || !FONT_ID.test(id)) return [];
    try {
      return [parse(JSON.parse(readFileSync(join(dir, entry.name), 'utf8')), id)];
    } catch {
      return [];
    }
  });
}

export function listTypography(dir: string): TypographyLibrary {
  const fonts = jsonFiles<LocalFont>(fontFiles(dir), (raw, id) => {
    const font = raw as LocalFont;
    if (
      typeof font.name !== 'string' ||
      !FONT_EXTENSIONS.some((ext) => font.file === `${id}.${ext}`) ||
      !Array.isArray(font.missing) ||
      !font.missing.every((char) => typeof char === 'string')
    )
      throw new Error('Invalid font metadata');
    return { ...font, id };
  });
  if (existsSync(join(dir, 'library', 'library.db'))) {
    const store = new LibraryStore(dir);
    const seen = new Set(fonts.map(({ id }) => id));
    try {
      for (const asset of store.assets('font')) {
        if (asset.review !== 'approved') continue;
        try {
          const { font } = inspectFont(store.file(asset.path));
          if (!seen.has(font.id)) {
            seen.add(font.id);
            fonts.push({ ...font, name: asset.name, file: asset.path.slice('fonts/'.length) });
          }
        } catch {
          // An unavailable font file is omitted from the picker.
        }
      }
    } finally {
      store.close();
    }
  }
  const styles = jsonFiles<SavedTextStyle>(styleFiles(dir), (raw, id) => ({
    id,
    style: textStyleSchema.parse(raw),
  }));
  return { fonts, styles };
}

export function inspectFont(path: string): { font: LocalFont; bytes: Buffer } {
  const ext = extname(path).slice(1).toLowerCase();
  if (!FONT_EXTENSIONS.some((candidate) => candidate === ext))
    throw new Error('Unsupported font extension');
  const info = statSync(path);
  if (!info.isFile() || info.size > MAX_FONT_BYTES) throw new Error('Invalid font size');
  const bytes = readFileSync(path);
  const signature = bytes.toString('latin1', 0, 4);
  const headers = {
    ttf: ['\0\x01\0\0', 'true'],
    otf: ['OTTO', '\0\x01\0\0'],
    woff: ['wOFF'],
    woff2: ['wOF2'],
  };
  if (!headers[ext as keyof typeof headers].includes(signature))
    throw new Error('Wrong font signature');
  if (
    (ext === 'woff' || ext === 'woff2') &&
    (bytes.length < 20 || bytes.readUInt32BE(16) > 64 * 1024 * 1024)
  )
    throw new Error('Invalid expanded font size');
  const decoded = create(bytes);
  if (!('hasGlyphForCodePoint' in decoded)) throw new Error('Font collections are unsupported');
  const missing = VI_FONT_CHARS.filter(
    (char) => !decoded.hasGlyphForCodePoint(char.codePointAt(0)!),
  );
  if (!decoded.numGlyphs || !decoded.characterSet.length) throw new Error('Empty font');
  const id = createHash('sha256').update(bytes).digest('hex').slice(0, 32);
  return {
    font: {
      id,
      name: (decoded.fullName || basename(path)).slice(0, 120),
      file: `${id}.${ext}`,
      missing,
    },
    bytes,
  };
}

export function importFonts(dir: string, paths: string[]): FontImportReport {
  const known = new Set(listTypography(dir).fonts.map(({ id }) => id));
  const report: FontImportReport = { imported: [], rejected: [], skipped: 0 };
  for (const path of paths) {
    try {
      const { font, bytes } = inspectFont(path);
      if (known.has(font.id)) {
        report.skipped++;
        continue;
      }
      atomicWrite(join(fontFiles(dir), font.file), bytes);
      atomicWrite(join(fontFiles(dir), `${font.id}.json`), JSON.stringify(font));
      known.add(font.id);
      report.imported.push(font);
    } catch {
      report.rejected.push(basename(path));
    }
  }
  return report;
}

export function readFont(dir: string, id: unknown): string {
  if (typeof id !== 'string' || !FONT_ID.test(id)) throw new Error('Invalid font ID');
  const font = listTypography(dir).fonts.find((candidate) => candidate.id === id);
  if (!font) throw new Error('Font not found');
  const { bytes } = inspectFont(join(fontFiles(dir), font.file));
  return bytes.toString('base64');
}

export function saveTextStyle(dir: string, id: unknown, value: unknown): SavedTextStyle {
  const style = textStyleSchema.parse(value);
  const key = id === null ? randomUUID().replaceAll('-', '') : id;
  if (typeof key !== 'string' || !FONT_ID.test(key)) throw new Error('Invalid style ID');
  if (FONT_ID.test(style.font) && !listTypography(dir).fonts.some((font) => font.id === style.font))
    throw new Error('Font not found');
  mkdirSync(styleFiles(dir), { recursive: true });
  atomicWrite(join(styleFiles(dir), `${key}.json`), JSON.stringify(style, null, 2));
  return { id: key, style };
}
