import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findHardcodedText } from './hardcoded-text';

const ROOTS = [resolve(__dirname, '..'), resolve(__dirname, '../../renderer')];

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return name.endsWith('.tsx') && !name.endsWith('.test.tsx') ? [path] : [];
  });
}

describe('no hard-coded text in components', () => {
  const files = ROOTS.flatMap(tsxFiles);

  it('finds the component files', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it.each(files.map((f) => [relative(resolve(__dirname, '../..'), f), f]))(
    '%s uses translations for all visible text',
    (_name, file) => {
      expect(findHardcodedText(file, readFileSync(file, 'utf8'))).toEqual([]);
    },
  );
});

describe('hard-coded text detector', () => {
  it('flags text written directly in JSX', () => {
    const source = `
      export const A = () => (
        <div title="Xin chào" aria-label={'Close'}>
          Tạo video
          {'Save'}
          {\`Hello \${name}\`}
          <Menu items={[{ id: 'x', label: 'Rename' }]} />
        </div>
      );`;
    expect(findHardcodedText('a.tsx', source).map((f) => f.kind)).toEqual([
      'attribute',
      'attribute',
      'jsx-text',
      'expression',
      'expression',
      'property',
    ]);
  });

  it('accepts translated text, symbols and technical attributes', () => {
    const source = `
      export const B = () => (
        <div className="vm-card" data-testid="card" role="dialog" title={t('a.b')}>
          {t('nav.home')} · 100% {count}
          <Menu items={[{ id: 'rename', label: t('x.y') }]} />
        </div>
      );`;
    expect(findHardcodedText('b.tsx', source)).toEqual([]);
  });
});
