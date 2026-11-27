import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BUILTIN_FONTS,
  FONT_ID,
  TEXT_ENTRANCES,
  TEXT_EXITS,
  TEXT_LETTERING,
  TEXT_STYLES,
  TEXT_SURFACES,
  VI_FONT_SAMPLE,
  type FontImportReport,
  type TextStyle,
  type TypographyLibrary,
} from '@core/textStyles';
import { clipMotion } from '@core/motion';
import { motionStyle } from '@render/composition/motionStyle';
import { Slider } from '../../components/Slider';
import { StyledText, loadStyleFont } from '@render/composition/StyledText';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Input } from '../../components/Input';
import { useRunTask } from '../../feedback/TaskContext';
import { text } from '../../feedback/types';
import './TypographyCard.css';

export function TypographyCard({ api }: { api: VoxMotionApi }) {
  const { t } = useTranslation();
  const run = useRunTask();
  const [library, setLibrary] = useState<TypographyLibrary | null>(null);
  const [report, setReport] = useState<FontImportReport | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<TextStyle>(TEXT_STYLES[0]!);
  const [frame, setFrame] = useState(35);
  const [sample, setSample] = useState(VI_FONT_SAMPLE);
  const [families, setFamilies] = useState<Record<string, string | null>>({});
  const fontSelect = useId();
  const refresh = () => void api.typographyList().then(setLibrary);
  const font = library?.fonts.find(({ id }) => id === draft.font);

  useEffect(() => {
    const ids = new Set([draft.font, ...(library?.styles.map(({ style }) => style.font) ?? [])]);
    let active = true;
    for (const item of library?.fonts ?? []) {
      if (!FONT_ID.test(item.id) || !ids.has(item.id)) continue;
      void api
        .typographyFont(item.id)
        .then((bytes) =>
          loadStyleFont(item.id, `data:font/${item.file.split('.').at(-1)};base64,${bytes}`),
        )
        .then(
          (value) => {
            if (active) setFamilies((current) => ({ ...current, [item.id]: value }));
          },
          () => {
            if (active) setFamilies((current) => ({ ...current, [item.id]: null }));
          },
        );
    }
    return () => {
      active = false;
    };
  }, [api, draft.font, library]);

  const importSelection = (folder: boolean) => {
    const key = folder
      ? 'settingsPage.typography.importFolder'
      : 'settingsPage.typography.importFiles';
    const task = run({
      title: text(key),
      category: 'library',
      run: () => api.typographyImport(folder, t(key)),
    });
    void task.result.then(
      (result) => {
        setReport(result);
        refresh();
      },
      () => undefined,
    );
  };

  const save = (copy: boolean) => {
    const task = run({
      title: text('settingsPage.typography.save'),
      category: 'library',
      run: () => api.typographySave(copy ? null : editing, draft),
    });
    void task.result.then(
      ({ id, style }) => {
        setEditing(id);
        setDraft(style);
        refresh();
      },
      () => undefined,
    );
  };

  const controls = [
    ['surface', TEXT_SURFACES],
    ['lettering', TEXT_LETTERING],
    ['enter', TEXT_ENTRANCES],
    ['exit', TEXT_EXITS],
  ] as const;

  const previewMotion = clipMotion(
    {
      duration: 91,
      keyframes: [],
      effects: [
        { name: draft.enter, params: {} },
        { name: draft.exit, params: {} },
      ],
    },
    frame,
  );
  return (
    <Card className="vm-settings__card">
      <details
        onToggle={(event) => {
          if (event.currentTarget.open && !library) refresh();
        }}
      >
        <summary className="vm-settings__title">{t('settingsPage.typography.title')}</summary>
        <div className="vm-typography">
          <div className="vm-settings__actions">
            <Button onClick={() => importSelection(false)}>
              {t('settingsPage.typography.importFiles')}
            </Button>
            <Button onClick={() => importSelection(true)}>
              {t('settingsPage.typography.importFolder')}
            </Button>
          </div>
          {report && (
            <div role="status">
              {t('settingsPage.typography.imported', {
                imported: report.imported.length,
                skipped: report.skipped,
                rejected: report.rejected.length,
              })}
              {report.rejected.length > 0 && (
                <ul>
                  {report.rejected.map((name, index) => (
                    <li key={index}>{name}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <label className="vm-field" htmlFor={fontSelect}>
            <span className="vm-field__label">{t('settingsPage.typography.font')}</span>
            <select
              id={fontSelect}
              className="vm-input"
              value={draft.font}
              onChange={(event) => setDraft({ ...draft, font: event.target.value })}
            >
              {BUILTIN_FONTS.map((id) => (
                <option key={id} value={id}>
                  {t(`settingsPage.typography.fonts.${id}`)}
                </option>
              ))}
              {library?.fonts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.missing.length ? ' ⚠' : ''}
                </option>
              ))}
            </select>
          </label>
          {font && font.missing.length > 0 && (
            <p role="status">
              {t('settingsPage.typography.missing', { chars: font.missing.join(' ') })}
            </p>
          )}
          {families[draft.font] === null && (
            <p role="status">{t('settingsPage.typography.unreadable')}</p>
          )}
          <Input
            label={t('settingsPage.typography.sample')}
            value={sample}
            maxLength={600}
            onChange={(event) => setSample(event.target.value)}
          />
          <Slider
            label={t('settingsPage.motion.frame')}
            value={frame}
            onChange={setFrame}
            max={90}
          />
          <div className="vm-typography__sample">
            <div style={motionStyle(previewMotion, 280, 136)}>
              <StyledText
                text={sample}
                style={draft}
                width={280}
                height={136}
                family={families[draft.font] ?? undefined}
              />
            </div>
          </div>
          <div className="vm-typography__controls">
            <Input
              label={t('settingsPage.typography.name')}
              value={draft.name}
              maxLength={70}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
            {(['ink', 'paper'] as const).map((key) => (
              <Input
                key={key}
                type="color"
                label={t(`settingsPage.typography.${key}`)}
                value={draft[key]}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
              />
            ))}
            {controls.map(([key, values]) => (
              <label className="vm-field" key={key}>
                <span className="vm-field__label">{t(`settingsPage.typography.${key}`)}</span>
                <select
                  className="vm-input"
                  value={draft[key]}
                  onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                >
                  {values.map((value) => (
                    <option key={value} value={value}>
                      {t(`settingsPage.typography.options.${value}`)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="vm-settings__actions">
            <Button disabled={!draft.name.trim()} onClick={() => save(false)}>
              {t('settingsPage.typography.save')}
            </Button>
            {editing && (
              <Button disabled={!draft.name.trim()} onClick={() => save(true)}>
                {t('settingsPage.typography.saveCopy')}
              </Button>
            )}
          </div>
          <ul className="vm-typography__gallery" data-testid="text-style-gallery">
            {[...TEXT_STYLES.map((style) => ({ id: null, style })), ...(library?.styles ?? [])].map(
              ({ id, style }) => (
                <li key={id ?? style.name}>
                  <button
                    type="button"
                    className="vm-button vm-button--secondary vm-typography__thumb"
                    onClick={() => {
                      setEditing(id);
                      setDraft(
                        id
                          ? style
                          : {
                              ...style,
                              name: t(`settingsPage.typography.presets.${style.name}`, {
                                defaultValue: style.name,
                              }),
                            },
                      );
                    }}
                  >
                    <span aria-hidden="true">
                      <StyledText
                        text={sample}
                        style={style}
                        width={132}
                        height={76}
                        family={families[style.font] ?? undefined}
                      />
                    </span>
                    <span>
                      {id
                        ? style.name
                        : t(`settingsPage.typography.presets.${style.name}`, {
                            defaultValue: style.name,
                          })}
                    </span>
                  </button>
                </li>
              ),
            )}
          </ul>
        </div>
      </details>
    </Card>
  );
}
