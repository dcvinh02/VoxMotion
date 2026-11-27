import { describe, expect, it } from 'vitest';
import { FALLBACK_LANGUAGE, isLanguage, resolveLanguage } from './locale';

describe('resolveLanguage', () => {
  it('picks Vietnamese for Vietnamese system locales', () => {
    expect(resolveLanguage(['vi-VN'])).toBe('vi');
    expect(resolveLanguage(['vi'])).toBe('vi');
    expect(resolveLanguage(['VI_vn'])).toBe('vi');
  });

  it('picks English for English system locales', () => {
    expect(resolveLanguage(['en-US'])).toBe('en');
    expect(resolveLanguage(['en-GB', 'vi-VN'])).toBe('en');
  });

  it('uses the first supported language in preference order', () => {
    expect(resolveLanguage(['fr-FR', 'vi-VN', 'en-US'])).toBe('vi');
  });

  it('falls back when nothing is supported or the list is empty', () => {
    expect(resolveLanguage(['fr-FR', 'ja-JP'])).toBe(FALLBACK_LANGUAGE);
    expect(resolveLanguage([])).toBe(FALLBACK_LANGUAGE);
    expect(resolveLanguage([undefined, null, ''])).toBe(FALLBACK_LANGUAGE);
  });

  it('validates language codes', () => {
    expect(isLanguage('vi')).toBe(true);
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('fr')).toBe(false);
    expect(isLanguage(3)).toBe(false);
  });
});
