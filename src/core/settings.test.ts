import { PAPER_MATERIALS } from './paper';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, applySettingsPatch, normalizeSettings } from './settings';

describe('normalizeSettings', () => {
  it('starts in dark mode, follows the system language and hides the log tab', () => {
    expect(DEFAULT_SETTINGS.theme).toBe('dark');
    expect(DEFAULT_SETTINGS.language).toBeNull();
    expect(DEFAULT_SETTINGS.showLogTab).toBe(false);
  });

  it('returns defaults for missing or broken input', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('nope')).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ language: 'fr', theme: 'pink', showLogTab: 'yes' })).toEqual(
      DEFAULT_SETTINGS,
    );
  });

  it('keeps valid values', () => {
    expect(normalizeSettings({ language: 'vi', theme: 'dark', showLogTab: true })).toEqual({
      ...DEFAULT_SETTINGS,
      language: 'vi',
      theme: 'dark',
      showLogTab: true,
    });
  });
});

describe('applySettingsPatch', () => {
  it('applies valid fields and ignores invalid ones', () => {
    const next = applySettingsPatch(DEFAULT_SETTINGS, {
      language: 'en',
      theme: 'wrong',
      showLogTab: 1,
    });
    expect(next).toEqual({ ...DEFAULT_SETTINGS, language: 'en' });
  });

  it('allows resetting language to follow the system', () => {
    const current = { ...DEFAULT_SETTINGS, language: 'vi' as const };
    expect(applySettingsPatch(current, { language: null }).language).toBeNull();
  });

  it('toggles the log tab', () => {
    expect(applySettingsPatch(DEFAULT_SETTINGS, { showLogTab: true }).showLogTab).toBe(true);
  });

  it('validates paper settings and keeps the custom material across normalization', () => {
    const material = { ...PAPER_MATERIALS.kraft, name: 'Giấy nâu' };
    const patch = { paperIntensity: 100, paper: material.name, customPapers: [material] };
    const saved = applySettingsPatch(DEFAULT_SETTINGS, patch);
    expect(normalizeSettings(JSON.parse(JSON.stringify(saved)))).toMatchObject(patch);
    expect(
      applySettingsPatch(saved, {
        paperIntensity: 101,
        paper: 'missing',
        customPapers: [material, { ...material }],
      }),
    ).toEqual(saved);
  });

  it('does not mutate the current settings', () => {
    const current = { ...DEFAULT_SETTINGS, theme: 'light' as const };
    applySettingsPatch(current, { theme: 'dark' });
    expect(current.theme).toBe('light');
  });
});
