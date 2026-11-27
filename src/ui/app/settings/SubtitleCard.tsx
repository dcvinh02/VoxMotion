import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DEFAULT_FPS,
  VIDEO_FORMAT_IDS,
  VIDEO_FORMATS,
  type VideoFormat,
} from '@core/project/formats';
import {
  DEFAULT_SUBTITLE,
  SAMPLE_SUBTITLE_WORDS,
  SUBTITLE_STYLES,
  subtitleCues,
  subtitleFrame,
  subtitleCueAt,
  type SubtitlePreference,
} from '@core/project/subtitles';
import { BUILTIN_FONTS, FONT_ID, type LocalFont } from '@core/textStyles';
import { SubtitleView } from '@render/composition/SubtitleView';
import { loadStyleFont } from '@render/composition/StyledText';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Slider } from '../../components/Slider';
import type { Preferences } from '../usePreferences';
import './SubtitleCard.css';

const cues = subtitleCues(SAMPLE_SUBTITLE_WORDS);

export function SubtitleCard({
  api,
  preferences,
}: {
  api: VoxMotionApi;
  preferences: Preferences;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<SubtitlePreference | null>(null);
  const [format, setFormat] = useState<VideoFormat>('16:9');
  const [frame, setFrame] = useState(subtitleFrame(2471, DEFAULT_FPS));
  const [fonts, setFonts] = useState<LocalFont[]>([]);
  const [loaded, setLoaded] = useState<{ id: string; family: string | null } | null>(null);
  const settings = draft ?? preferences.subtitlePreference ?? DEFAULT_SUBTITLE;
  const font = fonts.find(({ id }) => id === settings.font);
  useEffect(() => {
    if (!font) return;
    let active = true;
    void api
      .typographyFont(font.id)
      .then((bytes) =>
        loadStyleFont(font.id, `data:font/${font.file.split('.').at(-1)};base64,${bytes}`),
      )
      .then(
        (family) => {
          if (active) setLoaded({ id: font.id, family });
        },
        () => {
          if (active) setLoaded({ id: font.id, family: null });
        },
      );
    return () => {
      active = false;
    };
  }, [api, font]);

  const { width, height } = VIDEO_FORMATS[format];
  const scale = Math.min(300 / width, 275 / height);
  const cue = subtitleCueAt(cues, frame, DEFAULT_FPS);
  const saved = preferences.subtitlePreference ?? DEFAULT_SUBTITLE;
  return (
    <Card className="vm-settings__card">
      <details
        onToggle={(event) => {
          if (event.currentTarget.open)
            void api.typographyList().then(
              (library) => setFonts(library.fonts),
              () => setFonts([]),
            );
        }}
      >
        <summary className="vm-settings__title">{t('settingsPage.subtitles.title')}</summary>
        <div className="vm-subtitle-demo">
          <div className="vm-scene-options">
            <label className="vm-field">
              <span className="vm-field__label">{t('settingsPage.subtitles.style')}</span>
              <select
                className="vm-input"
                value={settings.style}
                onChange={(event) => {
                  const style = SUBTITLE_STYLES.find((value) => value === event.target.value);
                  if (style) setDraft({ ...settings, style });
                }}
              >
                {SUBTITLE_STYLES.map((style) => (
                  <option key={style} value={style}>
                    {t(`settingsPage.subtitles.styles.${style}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="vm-field">
              <span className="vm-field__label">{t('settingsPage.typography.font')}</span>
              <select
                className="vm-input"
                value={settings.font}
                onChange={(event) => setDraft({ ...settings, font: event.target.value })}
              >
                {BUILTIN_FONTS.map((id) => (
                  <option key={id} value={id}>
                    {t(`settingsPage.typography.fonts.${id}`)}
                  </option>
                ))}
                {FONT_ID.test(settings.font) && !font && (
                  <option value={settings.font} disabled>
                    {t('settingsPage.subtitles.missing')}
                  </option>
                )}
                {fonts.map(({ id, name, missing }) => (
                  <option key={id} value={id}>
                    {name}
                    {missing.length ? ' ⚠' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="vm-field">
              <span className="vm-field__label">{t('settingsPage.scenes.format')}</span>
              <select
                className="vm-input"
                value={format}
                onChange={(event) => {
                  const value = VIDEO_FORMAT_IDS.find((id) => id === event.target.value);
                  if (value) setFormat(value);
                }}
              >
                {VIDEO_FORMAT_IDS.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Slider
            label={t('settingsPage.subtitles.frame')}
            value={frame}
            max={239}
            onChange={setFrame}
            formatValue={(value) => `${(value / DEFAULT_FPS).toFixed(2)} s`}
          />
          <div
            className="vm-subtitle-demo__stage"
            style={{ width: width * scale, height: height * scale }}
            data-testid="subtitle-preview"
          >
            <div
              style={{
                position: 'relative',
                width,
                height,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }}
            >
              {cue && (
                <SubtitleView
                  cue={cue}
                  frame={frame}
                  fps={DEFAULT_FPS}
                  format={format}
                  subtitle={{ ...settings, words: SAMPLE_SUBTITLE_WORDS }}
                  family={loaded?.id === settings.font ? (loaded.family ?? undefined) : undefined}
                />
              )}
            </div>
          </div>
          <p className="vm-settings__description">{t('settingsPage.subtitles.mock')}</p>
          {loaded?.id === settings.font && loaded.family === null && (
            <p role="status">{t('settingsPage.typography.unreadable')}</p>
          )}
          <div className="vm-settings__actions">
            <Button
              disabled={
                (settings.style === saved.style && settings.font === saved.font) ||
                (FONT_ID.test(settings.font) && (!font || loaded?.id !== font.id || !loaded.family))
              }
              onClick={() => {
                preferences.saveSubtitlePreference(settings);
                setDraft(null);
              }}
            >
              {t('settingsPage.subtitles.save')}
            </Button>
          </div>
        </div>
      </details>
    </Card>
  );
}
