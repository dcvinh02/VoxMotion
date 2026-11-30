import type { SubtitlePreference } from '@core/project/subtitles';
import type { SceneSuggestion } from '@core/project/sceneTemplates';
import type { CustomPaper } from '@core/paper';
import { useCallback, useEffect, useState } from 'react';
import type { i18n } from 'i18next';
import type {
  AppSettings,
  BootstrapInfo,
  Language,
  ResolvedTheme,
  SettingsPatch,
  ThemePreference,
  TtsSource,
} from '@core/index';
import type { VoxMotionApi } from '../../preload/api';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function systemTheme(): ResolvedTheme {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches
    ? 'dark'
    : 'light';
}

export interface Preferences {
  language: Language;
  themePreference: ThemePreference;
  theme: ResolvedTheme;
  setLanguage(language: Language): void;
  setThemePreference(theme: ThemePreference): void;
  showLogTab: boolean;
  paperIntensity: number;
  paper: string;
  customPapers: CustomPaper[];
  sceneSuggestions: SceneSuggestion[];
  subtitlePreference: SubtitlePreference | null;
  loudness: number;
  setLoudness(value: number): void;
  ttsPriority: TtsSource[];
  setTtsPriority(priority: TtsSource[]): void;
  saveSubtitlePreference(preference: SubtitlePreference): void;
  saveSceneSuggestions(packs: SceneSuggestion[]): void;
  savePaper(paper: string, paperIntensity: number): void;
  addPaper(paper: CustomPaper): void;
  setShowLogTab(show: boolean): void;
}

/** Language and theme: applied immediately, then saved through the main process. */
export function usePreferences(
  api: VoxMotionApi,
  bootstrap: BootstrapInfo,
  i18n: i18n,
  /** Called when saving fails; `retry` tries the same save again. */
  onSaveError: (error: unknown, retry: () => void) => void,
): Preferences {
  const [settings, setSettings] = useState<AppSettings>(bootstrap.settings);
  const [osTheme, setOsTheme] = useState<ResolvedTheme>(systemTheme);

  const language = settings.language ?? bootstrap.systemLanguage;
  const theme = settings.theme === 'system' ? osTheme : settings.theme;

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(DARK_QUERY);
    const onChange = () => setOsTheme(query.matches ? 'dark' : 'light');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    if (i18n.language !== language) void i18n.changeLanguage(language);
  }, [language, i18n]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const save = useCallback(
    (patch: SettingsPatch) => {
      setSettings((current) => ({ ...current, ...patch }));
      const attempt = () =>
        api
          .updateSettings(patch)
          .then(setSettings, (error: unknown) => onSaveError(error, attempt));
      void attempt();
    },
    [api, onSaveError],
  );

  return {
    language,
    themePreference: settings.theme,
    theme,
    setLanguage: (next) => save({ language: next }),
    setThemePreference: (next) => save({ theme: next }),
    showLogTab: settings.showLogTab,
    paperIntensity: settings.paperIntensity,
    paper: settings.paper,
    customPapers: settings.customPapers,
    sceneSuggestions: settings.sceneSuggestions,
    subtitlePreference: settings.subtitlePreference,
    loudness: settings.loudness,
    setLoudness: (loudness) => save({ loudness }),
    ttsPriority: settings.ttsPriority,
    setTtsPriority: (ttsPriority) => save({ ttsPriority }),
    saveSubtitlePreference: (subtitlePreference) => save({ subtitlePreference }),
    saveSceneSuggestions: (sceneSuggestions) => save({ sceneSuggestions }),
    savePaper: (paper, paperIntensity) => save({ paper, paperIntensity }),
    addPaper: (paper) => save({ customPapers: [...settings.customPapers, paper] }),
    setShowLogTab: (show) => save({ showLogTab: show }),
  };
}
