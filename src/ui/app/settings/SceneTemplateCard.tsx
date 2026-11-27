import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { VIDEO_FORMAT_IDS, VIDEO_FORMATS, type VideoFormat } from '@core/project/formats';
import {
  SCENE_PLATFORMS,
  SCENE_TEMPLATE_IDS,
  SCENE_VARIANTS,
  sceneSuggestionSchema,
  sceneTemplateSchema,
  type ScenePlatform,
  type SceneTemplateId,
  type SceneVariant,
} from '@core/project/sceneTemplates';
import { SceneTemplateView } from '@render/composition/SceneTemplateView';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Switch } from '../../components/Switch';
import earth from '../../art/assets/apollo17.jpg';
import type { Preferences } from '../usePreferences';
import './SceneTemplateCard.css';

function Choice<T extends string>({
  label,
  values,
  value,
  change,
  labelFor,
}: {
  label: string;
  values: readonly T[];
  value: T;
  change(value: T): void;
  labelFor(value: T): ReactNode;
}) {
  return (
    <label className="vm-field">
      <span className="vm-field__label">{label}</span>
      <select
        className="vm-input"
        value={value}
        onChange={(event) => {
          const next = values.find((option) => option === event.target.value);
          if (next !== undefined) change(next);
        }}
      >
        {values.map((item) => (
          <option key={item} value={item}>
            {labelFor(item)}
          </option>
        ))}
      </select>
    </label>
  );
}

function suggestionsFrom(text: string | null) {
  if (text === null) return undefined;
  try {
    return sceneSuggestionSchema.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

export function SceneTemplateCard({ preferences }: { preferences: Preferences }) {
  const { t } = useTranslation();
  const [format, setFormat] = useState<VideoFormat>('16:9');
  const [variant, setVariant] = useState<SceneVariant>('stack');
  const [platform, setPlatform] = useState<ScenePlatform>('auto');
  const [selected, setSelected] = useState<SceneTemplateId>('hook');
  const [suggestion, setSuggestion] = useState('');
  const [draft, setDraft] = useState<string | null>(null);
  const [safe, setSafe] = useState(false);
  const [available, setAvailable] = useState(420);
  const preview = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!preview.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry?.contentRect.width) setAvailable(entry.contentRect.width);
    });
    observer.observe(preview.current);
    return () => observer.disconnect();
  }, []);

  const packs = preferences.sceneSuggestions;
  const locale = preferences.language;
  const suggestionIds = ['', ...packs.map(({ id }) => id)];
  const templateIds = packs.find(({ id }) => id === suggestion)?.templates ?? SCENE_TEMPLATE_IDS;
  const id = templateIds.includes(selected) ? selected : templateIds[0]!;
  const config = suggestionsFrom(draft);
  const labelFor = (key: SceneTemplateId) => t(`settingsPage.scenes.templates.${key}`);
  const examples = ['one', 'two', 'three'] as const;
  const scene = sceneTemplateSchema.parse({
    id,
    variant,
    platform,
    title: labelFor(id),
    subtitle: t('settingsPage.scenes.sampleSubtitle'),
    value:
      id === 'number'
        ? '1.234.567.890'
        : id === 'chapter'
          ? '02'
          : id === 'quote'
            ? t('settingsPage.scenes.sampleQuote')
            : id === 'closing'
              ? t('settingsPage.scenes.sampleAction')
              : t('settingsPage.scenes.sampleHook'),
    items: examples.map((key) => ({
      label: t(`settingsPage.scenes.sampleItems.${key}`),
      text: t('settingsPage.scenes.sampleDetail'),
    })),
    series: examples.map((key, i) => ({
      label: t(`settingsPage.scenes.sampleItems.${key}`),
      value: [24, 58, 40][i],
    })),
    pins: [
      { x: 0.26, y: 0.34 },
      { x: 0.53, y: 0.62 },
      { x: 0.78, y: 0.42 },
    ],
  });
  const { width, height } = VIDEO_FORMATS[format];
  const scale = Math.min(available / width, 440 / height);

  return (
    <Card className="vm-settings__card">
      <h2 className="vm-settings__title">{t('settingsPage.scenes.title')}</h2>
      <div className="vm-scene-options">
        <Choice
          label={t('settingsPage.scenes.suggestion')}
          values={suggestionIds}
          value={suggestionIds.includes(suggestion) ? suggestion : ''}
          change={setSuggestion}
          labelFor={(key) =>
            packs.find((pack) => pack.id === key)?.label[locale] ?? t('settingsPage.scenes.all')
          }
        />
        <Choice<SceneTemplateId>
          label={t('settingsPage.scenes.template')}
          values={templateIds}
          value={id}
          change={setSelected}
          labelFor={labelFor}
        />
        <Choice<VideoFormat>
          label={t('settingsPage.scenes.format')}
          values={VIDEO_FORMAT_IDS}
          value={format}
          change={setFormat}
          labelFor={(key) => key}
        />
        <Choice<SceneVariant>
          label={t('settingsPage.scenes.variant')}
          values={SCENE_VARIANTS}
          value={variant}
          change={setVariant}
          labelFor={(key) => t(`settingsPage.scenes.variants.${key}`)}
        />
        <Choice<ScenePlatform>
          label={t('settingsPage.scenes.platform')}
          values={SCENE_PLATFORMS}
          value={platform}
          change={setPlatform}
          labelFor={(key) => t(`settingsPage.scenes.platforms.${key}`)}
        />
        <Switch label={t('settingsPage.scenes.safe')} checked={safe} onChange={setSafe} />
      </div>
      <div className="vm-scene-preview" ref={preview} data-testid="scene-template-preview">
        <div style={{ width: width * scale, height: height * scale, overflow: 'hidden' }}>
          <div style={{ width, height, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
            <SceneTemplateView
              scene={scene}
              format={format}
              locale={locale}
              showSafe={safe}
              paperIntensity={preferences.paperIntensity}
              image={
                id === 'photo' ? (
                  <img
                    src={earth}
                    alt={t('settingsPage.paper.photo')}
                    style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : undefined
              }
            />
          </div>
        </div>
      </div>
      {id === 'map' && (
        <p className="vm-settings__description">{t('settingsPage.scenes.mapHint')}</p>
      )}
      <details className="vm-scene-editor">
        <summary>{t('settingsPage.scenes.edit')}</summary>
        <label className="vm-field">
          <span className="vm-field__label">{t('settingsPage.scenes.data')}</span>
          <textarea
            className="vm-input vm-mono"
            rows={10}
            maxLength={64000}
            value={draft ?? JSON.stringify(packs, null, 2)}
            onChange={(event) => setDraft(event.target.value)}
            aria-invalid={draft !== null && !config}
          />
        </label>
        {draft !== null && !config && <p role="status">{t('settingsPage.scenes.invalid')}</p>}
        <Button
          disabled={!config}
          onClick={() => {
            if (!config) return;
            preferences.saveSceneSuggestions(config);
            setDraft(null);
          }}
        >
          {t('settingsPage.scenes.save')}
        </Button>
      </details>
    </Card>
  );
}
