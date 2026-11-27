import { isLanguage, type Language } from './locale';

export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedTheme = Exclude<ThemePreference, 'system'>;

export const SETTINGS_VERSION = 1;

/** App-wide settings stored in settings.json inside the data folder. */
export interface AppSettings {
  version: typeof SETTINGS_VERSION;
  /** null = follow the operating system language. */
  language: Language | null;
  theme: ThemePreference;
  /** The hidden log tab (also toggled with Ctrl/Cmd+Shift+L). */
  showLogTab: boolean;
}

export type SettingsPatch = Partial<Pick<AppSettings, 'language' | 'theme' | 'showLogTab'>>;

/** Dark is the default: video work reads best on a dark canvas. Users can switch any time. */
export const DEFAULT_SETTINGS: AppSettings = {
  version: SETTINGS_VERSION,
  language: null,
  theme: 'dark',
  showLogTab: false,
};

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (THEME_PREFERENCES as readonly string[]).includes(value);
}

/** Turns any parsed JSON into valid settings, dropping unknown or broken values. */
export function normalizeSettings(raw: unknown): AppSettings {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    version: SETTINGS_VERSION,
    language: isLanguage(source.language) ? source.language : DEFAULT_SETTINGS.language,
    theme: isThemePreference(source.theme) ? source.theme : DEFAULT_SETTINGS.theme,
    showLogTab:
      typeof source.showLogTab === 'boolean' ? source.showLogTab : DEFAULT_SETTINGS.showLogTab,
  };
}

/** Applies a patch coming from the renderer; invalid fields are ignored. */
export function applySettingsPatch(current: AppSettings, patch: unknown): AppSettings {
  const source =
    typeof patch === 'object' && patch !== null ? (patch as Record<string, unknown>) : {};
  const next: AppSettings = { ...current };
  if ('language' in source && (source.language === null || isLanguage(source.language))) {
    next.language = source.language;
  }
  if ('theme' in source && isThemePreference(source.theme)) {
    next.theme = source.theme;
  }
  if ('showLogTab' in source && typeof source.showLogTab === 'boolean') {
    next.showLogTab = source.showLogTab;
  }
  return next;
}
