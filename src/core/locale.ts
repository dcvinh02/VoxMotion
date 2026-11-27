/** Interface languages supported by VoxMotion. Add a new code here to add a language. */
export const SUPPORTED_LANGUAGES = ['vi', 'en'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

/** Used when the system language is not one we support. */
export const FALLBACK_LANGUAGE: Language = 'en';

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/**
 * Picks the interface language from a list of system locales (most preferred first),
 * e.g. ["vi-VN", "en-US"]. The first locale whose base language we support wins.
 */
export function resolveLanguage(systemLocales: readonly (string | undefined | null)[]): Language {
  for (const locale of systemLocales) {
    if (!locale) continue;
    const base = locale.trim().toLowerCase().split(/[-_]/)[0];
    if (isLanguage(base)) return base;
  }
  return FALLBACK_LANGUAGE;
}
