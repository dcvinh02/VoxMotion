import { readFileSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import { SaxesParser } from 'saxes';
import { openPromise } from 'yauzl';
import { batchInput } from '@core/project/batch';
import { ProviderError } from '../providers';

const maxBytes = 8_000_000;
const isHeader = (value: string) => /^(topic|topics|title|chủ đề|tiêu đề)$/iu.test(value.trim());

function topics(rows: string[][]) {
  const first = rows.find((row) => row.some((value) => value?.trim())) ?? [];
  const column = first.findIndex((value) => value !== undefined && isHeader(value));
  const values = rows
    .filter((row) => row !== first || column === -1)
    .map((row) => row[Math.max(0, column)]?.trim() ?? '')
    .filter(Boolean);
  return batchInput.shape.topics.parse(values);
}

function delimited(text: string, separator: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += char;
        index++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && !field) quoted = true;
    else if (char === separator) {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (char === '\r' && text[index + 1] === '\n') index++;
    } else field += char;
  }
  if (quoted) throw new ProviderError('invalid');
  rows.push([...row, field]);
  return rows;
}

export function csvTopics(text: string) {
  const raw = text.replace(/^\uFEFF/, '');
  const separators = [',', ';', '\t'];
  const candidates = separators.flatMap((separator) => {
    try {
      return [delimited(raw, separator)];
    } catch {
      return [];
    }
  });
  const selected =
    candidates.find((rows) => rows[0]!.length > 1 && rows[0]?.some(isHeader)) ??
    candidates.find((rows) => rows[0]!.length > 1) ??
    candidates[0];
  if (!selected) throw new ProviderError('invalid');
  return topics(selected);
}

export function excelTopics(sheet: string, strings = '') {
  const shared: string[] = [];
  if (strings) {
    let value = '';
    let text = false;
    const xml = new SaxesParser();
    xml.on('opentag', ({ name }) => {
      if (name === 'si') value = '';
      if (name === 't') text = true;
    });
    xml.on('text', (part) => {
      if (text) value += part;
    });
    xml.on('closetag', ({ name }) => {
      if (name === 't') text = false;
      if (name === 'si') shared.push(value);
    });
    xml.write(strings).close();
  }
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let type = '';
  let column = 0;
  let text = false;
  const xml = new SaxesParser();
  xml.on('opentag', ({ name, attributes }) => {
    if (name === 'row') row = [];
    if (name === 'c') {
      value = '';
      type = attributes.t ?? '';
      const letters = attributes.r?.match(/^[A-Z]{1,3}(?=\d)/)?.[0];
      column = letters
        ? [...letters].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0) - 1
        : row.length;
      if (column >= 16384) throw new ProviderError('invalid');
    }
    if (name === 'v' || name === 't') text = true;
  });
  xml.on('text', (part) => {
    if (text) value += part;
  });
  xml.on('closetag', ({ name }) => {
    if (name === 'v' || name === 't') text = false;
    if (name === 'c') row[column] = type === 's' ? (shared[Number(value)] ?? '') : value;
    if (name === 'row') rows.push(row);
  });
  xml.write(sheet).close();
  return topics(rows);
}

export async function readBatchTopics(file: string) {
  if (statSync(file).size > maxBytes) throw new ProviderError('invalid');
  const ext = extname(file).toLowerCase();
  if (ext === '.csv') {
    const raw = readFileSync(file);
    return csvTopics(
      raw[0] === 0xff && raw[1] === 0xfe ? raw.toString('utf16le') : raw.toString('utf8'),
    );
  }
  if (ext !== '.xlsx') throw new ProviderError('invalid');
  const zip = await openPromise(file, { autoClose: false });
  try {
    let sheet = '';
    let number = Infinity;
    let shared = '';
    let bytes = 0;
    for await (const entry of zip.eachEntry()) {
      const id = entry.fileName.match(/^xl\/worksheets\/sheet(\d+)\.xml$/)?.[1];
      const strings = entry.fileName === 'xl/sharedStrings.xml';
      if (!strings && (!id || Number(id) >= number)) continue;
      bytes += entry.uncompressedSize;
      if (bytes > maxBytes) throw new ProviderError('invalid');
      const chunks: Buffer[] = [];
      for await (const chunk of await zip.openReadStreamPromise(entry))
        chunks.push(chunk as Buffer);
      const xml = Buffer.concat(chunks).toString('utf8');
      if (strings) shared = xml;
      else {
        sheet = xml;
        number = Number(id);
      }
    }
    if (!sheet) throw new ProviderError('invalid');
    return excelTopics(sheet, shared);
  } finally {
    zip.close();
  }
}
