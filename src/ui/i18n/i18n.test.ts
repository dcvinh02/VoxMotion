import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGUAGES } from '@core/locale';
import { createI18n, messages } from './index';

type Tree = { readonly [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();

const flat = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((lang) => [lang, flatten(messages[lang] as Tree)]),
) as Record<(typeof SUPPORTED_LANGUAGES)[number], Map<string, string>>;

describe('translations', () => {
  it('vi and en have exactly the same keys', () => {
    const vi = [...flat.vi.keys()].sort();
    const en = [...flat.en.keys()].sort();
    expect(
      en.filter((k) => !flat.vi.has(k)),
      'keys only in en',
    ).toEqual([]);
    expect(
      vi.filter((k) => !flat.en.has(k)),
      'keys only in vi',
    ).toEqual([]);
    expect(vi.length).toBeGreaterThan(0);
  });

  it.each(SUPPORTED_LANGUAGES)('%s has no empty texts', (lang) => {
    const empty = [...flat[lang]].filter(([, v]) => v.trim() === '').map(([k]) => k);
    expect(empty).toEqual([]);
  });

  it('uses the same {{placeholders}} in every language', () => {
    for (const [key, viText] of flat.vi) {
      expect(placeholders(flat.en.get(key) ?? ''), key).toEqual(placeholders(viText));
    }
  });

  it('switches language instantly', async () => {
    const i18n = createI18n('vi');
    expect(i18n.t('nav.settings')).toBe('Cài đặt');
    await i18n.changeLanguage('en');
    expect(i18n.t('nav.settings')).toBe('Settings');
  });
});

describe('keys used in the interface exist', () => {
  const uiRoot = resolve(__dirname, '..');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(path);
    }
  };
  walk(uiRoot);
  walk(resolve(uiRoot, '../renderer'));

  it('every literal t("...") key is defined in vi and en', () => {
    const missing: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) {
        const key = match[1] ?? '';
        if (!flat.vi.has(key) || !flat.en.has(key)) missing.push(`${file}: ${key}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
