import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { TEXT_STYLES } from '@core/textStyles';
import { ensureDataLayout } from './dataDir';
import {
  importFonts,
  inspectFont,
  listTypography,
  readFont,
  saveTextStyle,
} from './typographyLibrary';

const fixture = (file: string) => resolve('node_modules/@fontsource/be-vietnam-pro/files', file);
it('imports WOFF/WOFF2, flags incomplete Vietnamese coverage and rejects corrupted font data', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vox-typography-'));
  try {
    ensureDataLayout(dir);
    const corrupt = join(dir, 'broken.woff2');
    writeFileSync(corrupt, 'wOF2\0\0');
    const latin = fixture('be-vietnam-pro-latin-600-normal.woff2');
    const vietnamese = fixture('be-vietnam-pro-vietnamese-600-normal.woff');
    expect(inspectFont(latin).font.missing).toContain('ễ');
    expect(inspectFont(vietnamese).font.missing).not.toContain('ễ');
    const report = importFonts(dir, [latin, vietnamese, corrupt, latin]);
    expect(report.imported).toHaveLength(2);
    expect(report.rejected).toEqual(['broken.woff2']);
    expect(report.skipped).toBe(1);
    const font = report.imported[0]!;
    expect(Buffer.from(readFont(dir, font.id), 'base64').toString('ascii', 0, 4)).toBe('wOF2');
    expect(() => readFont(dir, '../outside')).toThrow();
    const first = saveTextStyle(dir, null, { ...TEXT_STYLES[0], name: 'Chữ Việt', font: font.id });
    const revised = saveTextStyle(dir, first.id, { ...first.style, name: 'Chữ Việt mới' });
    expect(listTypography(dir).styles).toEqual([revised]);
    expect(() =>
      saveTextStyle(dir, first.id, { ...first.style, paper: 'url(https://example.com)' }),
    ).toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
