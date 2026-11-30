import { pronunciationDictionary, type PronunciationDictionary } from './speech/pronunciation';
import { DEFAULT_LUFS, loudnessSchema } from './project/audio';
import { subtitlePreferenceSchema, type SubtitlePreference } from './project/subtitles';
import {
  DEFAULT_SCENE_SUGGESTIONS,
  sceneSuggestionSchema,
  type SceneSuggestion,
} from './project/sceneTemplates';
import {
  DEFAULT_PAPER_INTENSITY,
  customPapersSchema,
  hasPaper,
  isPaperIntensity,
  type CustomPaper,
} from './paper';
import { isLanguage, type Language } from './locale';

export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedTheme = Exclude<ThemePreference, 'system'>;

export const TTS_SOURCES = ['cloud', 'vieneu', 'local'] as const;
export type TtsSource = (typeof TTS_SOURCES)[number];

export const SETTINGS_VERSION = 1;

/** App-wide settings stored in settings.json inside the data folder. */
export interface AppSettings {
  version: typeof SETTINGS_VERSION;
  /** null = follow the operating system language. */
  language: Language | null;
  theme: ThemePreference;
  /** The hidden log tab (also toggled with Ctrl/Cmd+Shift+L). */
  showLogTab: boolean;
  paperIntensity: number;
  paper: string;
  customPapers: CustomPaper[];
  sceneSuggestions: SceneSuggestion[];
  subtitlePreference: SubtitlePreference | null;
  loudness: number;
  pronunciation: PronunciationDictionary;
  /** Ordered TTS priority & automatic fallback chain (default: Cloud -> VieNeu-TTS -> Local server). */
  ttsPriority: TtsSource[];
}

export type SettingsPatch = Partial<Omit<AppSettings, 'version'>>;

/** Dark is the default: video work reads best on a dark canvas. Users can switch any time. */
export const DEFAULT_SETTINGS: AppSettings = {
  version: SETTINGS_VERSION,
  language: null,
  theme: 'dark',
  showLogTab: false,
  paperIntensity: DEFAULT_PAPER_INTENSITY,
  paper: 'cream',
  customPapers: [],
  sceneSuggestions: DEFAULT_SCENE_SUGGESTIONS,
  subtitlePreference: null,
  loudness: DEFAULT_LUFS,
  pronunciation: [],
  ttsPriority: ['cloud', 'vieneu', 'local'],
};

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (THEME_PREFERENCES as readonly string[]).includes(value);
}

export function normalizeTtsPriority(value: unknown): TtsSource[] {
  if (!Array.isArray(value)) return [...DEFAULT_SETTINGS.ttsPriority];
  const valid = value.filter(
    (entry): entry is TtsSource =>
      typeof entry === 'string' && (TTS_SOURCES as readonly string[]).includes(entry),
  );
  const seen = new Set<TtsSource>();
  const ordered: TtsSource[] = [];
  for (const item of valid) {
    if (!seen.has(item)) {
      seen.add(item);
      ordered.push(item);
    }
  }
  for (const fallback of TTS_SOURCES) {
    if (!seen.has(fallback)) ordered.push(fallback);
  }
  return ordered;
}

/** Turns any parsed JSON into valid settings, dropping unknown or broken values. */
export function normalizeSettings(raw: unknown): AppSettings {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const customPapers = customPapersSchema.safeParse(source.customPapers).data ?? [];
  return {
    customPapers,
    pronunciation: pronunciationDictionary.safeParse(source.pronunciation).data ?? [],
    loudness: loudnessSchema.safeParse(source.loudness).data ?? DEFAULT_LUFS,
    subtitlePreference:
      subtitlePreferenceSchema.nullable().safeParse(source.subtitlePreference).data ?? null,
    sceneSuggestions:
      sceneSuggestionSchema.safeParse(source.sceneSuggestions).data ?? DEFAULT_SCENE_SUGGESTIONS,
    paper: hasPaper(source.paper, customPapers) ? source.paper : DEFAULT_SETTINGS.paper,
    version: SETTINGS_VERSION,
    language: isLanguage(source.language) ? source.language : DEFAULT_SETTINGS.language,
    theme: isThemePreference(source.theme) ? source.theme : DEFAULT_SETTINGS.theme,
    paperIntensity: isPaperIntensity(source.paperIntensity)
      ? source.paperIntensity
      : DEFAULT_PAPER_INTENSITY,
    showLogTab:
      typeof source.showLogTab === 'boolean' ? source.showLogTab : DEFAULT_SETTINGS.showLogTab,
    ttsPriority: normalizeTtsPriority(source.ttsPriority),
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
  if (isPaperIntensity(source.paperIntensity)) next.paperIntensity = source.paperIntensity;
  const papers = customPapersSchema.safeParse(source.customPapers);
  if (papers.success) next.customPapers = papers.data;
  const suggestions = sceneSuggestionSchema.safeParse(source.sceneSuggestions);
  const subtitles = subtitlePreferenceSchema.nullable().safeParse(source.subtitlePreference);
  if (subtitles.success) next.subtitlePreference = subtitles.data;
  if (suggestions.success) next.sceneSuggestions = suggestions.data;
  if (hasPaper(source.paper, next.customPapers)) next.paper = source.paper;
  if (!hasPaper(next.paper, next.customPapers)) next.paper = DEFAULT_SETTINGS.paper;
  const dictionary = pronunciationDictionary.safeParse(source.pronunciation);
  if (dictionary.success) next.pronunciation = dictionary.data;
  const loudness = loudnessSchema.safeParse(source.loudness);
  if (loudness.success) next.loudness = loudness.data;
  if ('ttsPriority' in source && Array.isArray(source.ttsPriority)) {
    next.ttsPriority = normalizeTtsPriority(source.ttsPriority);
  }
  return next;
}
