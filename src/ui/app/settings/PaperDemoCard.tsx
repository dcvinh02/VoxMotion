import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  customPaperSchema,
  MAX_CUSTOM_PAPERS,
  PAPER_MARKS,
  PAPER_MATERIALS,
  paperMaterial,
  type PaperMaterial,
} from '@core/paper';
import { PaperLayer } from '@render/composition/PaperLayer';
import earth from '../../art/assets/apollo17.jpg';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Input } from '../../components/Input';
import { Slider } from '../../components/Slider';
import type { Preferences } from '../usePreferences';
import './PaperDemoCard.css';

const materials = Object.keys(PAPER_MATERIALS) as (keyof typeof PAPER_MATERIALS)[];
const parameters = ['fibre', 'grain', 'relief'] as const;
// A hand-drawn alpha mask for the sample. Project photos use the mask asset attached to the clip.
const earthMask = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 520"><ellipse cx="257" cy="258" rx="244" ry="240"/></svg>',
)}`;

export function PaperDemoCard({ preferences }: { preferences: Preferences }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<number | null>(null);
  const [paper, selectPaper] = useState<string | null>(null);
  const [frame, setFrame] = useState(0);
  const [name, setName] = useState('');
  const [custom, setCustom] = useState<PaperMaterial>(PAPER_MATERIALS.cream);
  const intensity = draft ?? preferences.paperIntensity;
  const selected = paper ?? preferences.paper;
  const selectedMaterial = paperMaterial(selected, preferences.customPapers);
  const candidate = customPaperSchema.safeParse({ ...custom, name });
  const duplicate = preferences.customPapers.some(
    (entry) => entry.name.toLowerCase() === name.trim().toLowerCase(),
  );
  const full = preferences.customPapers.length >= MAX_CUSTOM_PAPERS;
  const swatches = [
    ...materials.map((key) => ({
      key,
      label: t(`settingsPage.paper.${key}`),
      material: PAPER_MATERIALS[key],
    })),
    ...preferences.customPapers.map((material) => ({
      key: material.name,
      label: material.name,
      material,
    })),
  ];

  return (
    <Card className="vm-settings__card">
      <h2 className="vm-settings__title">{t('settingsPage.paper.title')}</h2>
      <Slider
        label={t('settingsPage.paper.intensity')}
        value={intensity}
        onChange={setDraft}
        formatValue={(n) => `${n}%`}
      />
      <div className="vm-settings__actions">
        <Button
          disabled={intensity === preferences.paperIntensity && selected === preferences.paper}
          onClick={() => {
            preferences.savePaper(selected, intensity);
            setDraft(null);
            selectPaper(null);
          }}
        >
          {t('settingsPage.paper.save')}
        </Button>
      </div>
      <ul className="vm-paper-demo">
        {swatches.map(({ key, label, material }) => (
          <li key={key}>
            <Button
              variant="secondary"
              className="vm-paper-demo__swatch"
              aria-pressed={selected === key}
              onClick={() => selectPaper(key)}
            >
              <PaperLayer
                material={material}
                seed={820}
                intensity={intensity}
                frame={frame}
                style={{ height: 72 }}
              />
              <span>{label}</span>
            </Button>
          </li>
        ))}
      </ul>
      <Slider label={t('settingsPage.paper.frame')} value={frame} onChange={setFrame} max={89} />
      <ul className="vm-paper-demo vm-paper-demo--photos">
        {(['pasted', 'cutout'] as const).map((mode) => (
          <li key={mode}>
            <PaperLayer
              mode={mode}
              mask={earthMask}
              material={selectedMaterial}
              seed={128}
              intensity={intensity}
              frame={frame}
              progress={frame / 89}
              depth={3}
              style={{ aspectRatio: '1', width: '100%', maxWidth: 180, marginInline: 'auto' }}
            >
              <img src={earth} alt={t('settingsPage.paper.photo')} />
            </PaperLayer>
            <span>{t(`settingsPage.paper.${mode}`)}</span>
          </li>
        ))}
      </ul>
      <details className="vm-paper-demo__custom">
        <summary>{t('settingsPage.paper.add')}</summary>
        <Input
          label={t('settingsPage.paper.name')}
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={duplicate ? t('settingsPage.paper.duplicate') : undefined}
        />
        <Input
          label={t('settingsPage.paper.color')}
          type="color"
          value={custom.color}
          onChange={(event) => setCustom({ ...custom, color: event.target.value })}
        />
        {parameters.map((key) => (
          <Slider
            key={key}
            label={t(`settingsPage.paper.${key}`)}
            value={Math.round(custom[key] * 100)}
            onChange={(value) => setCustom({ ...custom, [key]: value / 100 })}
          />
        ))}
        <label>
          {t('settingsPage.paper.marks')}
          <select
            value={custom.marks}
            onChange={(event) => {
              const marks = PAPER_MARKS.find((key) => key === event.target.value);
              if (marks) setCustom({ ...custom, marks });
            }}
          >
            {PAPER_MARKS.map((key) => (
              <option key={key} value={key}>
                {t(`settingsPage.paper.${key}`)}
              </option>
            ))}
          </select>
        </label>
        <PaperLayer
          material={custom}
          seed={820}
          intensity={intensity}
          frame={frame}
          style={{ width: 112, height: 72 }}
        />
        <Button
          disabled={!candidate.success || duplicate || full}
          onClick={() => {
            if (!candidate.success) return;
            preferences.addPaper(candidate.data);
            selectPaper(candidate.data.name);
            setName('');
          }}
        >
          {t('settingsPage.paper.add')}
        </Button>
        {full && <p>{t('settingsPage.paper.full', { count: MAX_CUSTOM_PAPERS })}</p>}
      </details>
    </Card>
  );
}
