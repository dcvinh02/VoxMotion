import { describe, expect, it } from 'vitest';
import { ERROR_KINDS, ERROR_SPECS } from '@core/errors';
import { SAMPLES } from '@core/__fixtures__/errorSamples';
import { SUPPORTED_LANGUAGES } from '@core/locale';
import { createI18n, messages } from '../i18n';
import { toFriendlyError } from './friendlyError';

/** Generic messages the notification standard forbids. */
const FORBIDDEN = [
  /đã xảy ra lỗi/i,
  /lỗi không xác định/i,
  /an error (has )?occurred/i,
  /something went wrong/i,
  /unknown error/i,
];

describe.each(SUPPORTED_LANGUAGES)('friendly errors in %s', (language) => {
  const i18n = createI18n(language);

  it.each(ERROR_KINDS)('%s has a title, why, impact and at least one action', (kind) => {
    for (const sample of SAMPLES[kind]) {
      const notice = toFriendlyError(sample, i18n.t);
      expect(notice.kind).toBe(kind);
      expect(notice.level).toBe(ERROR_SPECS[kind].level);
      for (const part of [notice.title, notice.reason, notice.impact]) {
        expect(part.trim().length).toBeGreaterThan(5);
        expect(part).not.toMatch(/^errors\./);
        for (const bad of FORBIDDEN) expect(part).not.toMatch(bad);
      }
      expect(notice.title).not.toBe(notice.reason);
      expect(notice.actions.length).toBeGreaterThan(0);
      expect(notice.actions[0].primary).toBe(true);
      for (const action of notice.actions) {
        expect(action.label.trim()).not.toBe('');
        expect(action.label).not.toMatch(/^errors\./);
      }
      expect(notice.details).toBeTruthy();
    }
  });
});

describe('toFriendlyError', () => {
  it('uses the right language', () => {
    const error = SAMPLES.offline[0];
    expect(toFriendlyError(error, createI18n('vi').t).title).toBe('Không có kết nối mạng');
    expect(toFriendlyError(error, createI18n('en').t).title).toBe('No internet connection');
  });

  it('lets callers describe the exact situation and handle actions', () => {
    const calls: string[] = [];
    const notice = toFriendlyError(SAMPLES.diskFull[0], createI18n('vi').t, {
      title: 'Chưa lưu được dự án',
      onAction: (id) => calls.push(id),
    });
    expect(notice.title).toBe('Chưa lưu được dự án');
    expect(notice.reason).toBe(messages.vi.errors.diskFull.reason);
    notice.actions.forEach((action) => action.onClick?.());
    expect(calls).toEqual([...ERROR_SPECS.diskFull.actions]);
  });

  it('never shows API keys in the technical details', () => {
    const notice = toFriendlyError(
      Object.assign(new Error('Incorrect API key provided: sk-live-abcdefghijklmnop'), {
        status: 401,
      }),
      createI18n('en').t,
    );
    expect(notice.kind).toBe('invalidKey');
    expect(notice.details).not.toContain('sk-live-abcdefghijklmnop');
  });
});

describe('translation files', () => {
  it('contain none of the forbidden generic messages', () => {
    const all = JSON.stringify(messages);
    for (const bad of FORBIDDEN) expect(all).not.toMatch(bad);
  });
});
