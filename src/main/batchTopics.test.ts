import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ZipFile } from 'yazl';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { expect, it } from 'vitest';
import { csvTopics, readBatchTopics } from './batchTopics';

it('reads a Vietnamese CSV header and quoted topics', () => {
  expect(csvTopics('\uFEFFThứ tự;Chủ đề\r\n1;"Mưa, nắng"\r\n2;"Tờ báo ""Mới"""\r\n')).toEqual([
    'Mưa, nắng',
    'Tờ báo "Mới"',
  ]);
  expect(csvTopics('Topic,Notes\r\n"Two\nlines",Extra')).toEqual(['Two\nlines']);
});

it('reads the topic column from an XLSX worksheet with shared and inline strings', async () => {
  const root = mkdtempSync(join(tmpdir(), 'vox-xlsx-'));
  try {
    const file = join(root, 'topics.xlsx');
    const zip = new ZipFile();
    zip.addBuffer(
      Buffer.from(
        '<sst><si><t>Chủ đề</t></si><si><r><t>Đô thị</t></r><r><t> xanh</t></r></si></sst>',
      ),
      'xl/sharedStrings.xml',
    );
    zip.addBuffer(
      Buffer.from(
        '<worksheet><sheetData><row><c r="B1" t="s"><v>0</v></c></row><row><c r="B2" t="s"><v>1</v></c></row><row><c r="B3" t="inlineStr"><is><t>Điện gió</t></is></c></row></sheetData></worksheet>',
      ),
      'xl/worksheets/sheet1.xml',
    );
    zip.end();
    await pipeline(zip.outputStream, createWriteStream(file));
    await expect(readBatchTopics(file)).resolves.toEqual(['Đô thị xanh', 'Điện gió']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
