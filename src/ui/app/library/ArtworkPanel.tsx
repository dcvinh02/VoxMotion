import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { VoxMotionApi } from '../../../preload/api';
import { useRunTask } from '../../feedback/TaskContext';
import { Button } from '../../components/Button';
import { text } from '../../feedback/types';
export function ArtworkPanel({
  api,
  initialDescription = '',
  defaultOpen = false,
  onSelected,
}: {
  api: VoxMotionApi;
  initialDescription?: string;
  defaultOpen?: boolean;
  onSelected?: () => void;
}) {
  const { t } = useTranslation(),
    run = useRunTask();
  const [description, setDescription] = useState(initialDescription),
    [base, setBase] = useState<string>(),
    [note, setNote] = useState(''),
    [mode, setMode] = useState<'svg' | 'raster'>('svg'),
    [usd, setUsd] = useState<number>(),
    [versions, setVersions] = useState<
      {
        id: string;
        png: string;
        note?: string;
        costUsd?: number;
        description: string;
        mode?: 'svg' | 'raster';
      }[]
    >([]),
    [error, setError] = useState('');
  function perform(action: 'list' | 'quote' | 'draw' | 'select', id?: string) {
    const task = run({
      title: text('artwork.title'),
      category: 'ai',
      run: () =>
        api.artwork({
          action,
          description: description || undefined,
          note,
          id: id ?? base,
          approvedUsd: usd,
          mode,
        }),
    });
    void task.result.then(
      (r) => {
        if (!r.ok) {
          setError(t(`ai.errors.${r.error}`));
          return;
        }
        setError('');
        if (action === 'quote') setUsd(r.data.usd);
        else {
          setVersions(r.data.versions);
          if (action === 'select') onSelected?.();
        }
      },
      () => {
        setError(t('ai.errors.response'));
      },
    );
  }
  return (
    <details
      className="vm-artwork"
      open={defaultOpen || undefined}
      onToggle={(e) => {
        if (e.currentTarget.open) perform('list');
      }}
    >
      <summary>{t('artwork.title')}</summary>
      <label>
        {t('artwork.modeLabel')}
        <select
          value={mode}
          onChange={(e) => {
            setMode(e.target.value === 'raster' ? 'raster' : 'svg');
            setUsd(undefined);
          }}
        >
          <option value="svg">{t('artwork.modeSvg')}</option>
          <option value="raster">{t('artwork.modeRaster')}</option>
        </select>
      </label>
      <label>
        {t('artwork.description')}
        <input
          value={description}
          onChange={(e) => {
            setDescription(e.target.value);
            setUsd(undefined);
          }}
        />
      </label>
      <label>
        {t('artwork.note')}
        <input
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setUsd(undefined);
          }}
        />
      </label>
      <Button disabled={!description.trim()} onClick={() => perform('quote')}>
        {t('artwork.quote')}
      </Button>
      {usd !== undefined && (
        <Button
          onClick={() => {
            perform('draw');
            setUsd(undefined);
          }}
        >
          {t('artwork.draw')} ·{' '}
          {new Intl.NumberFormat(undefined, {
            style: 'currency',
            currency: 'USD',
            maximumFractionDigits: 6,
          }).format(usd)}
        </Button>
      )}
      <p role="status">{error}</p>
      <div className="vm-settings__actions">
        {versions.map((v) => (
          <figure key={v.id}>
            <img width={180} src={'data:image/png;base64,' + v.png} alt={v.description} />
            <figcaption>
              {v.description}
              {v.note && <small> · {v.note}</small>}
              {v.costUsd !== undefined && (
                <small>
                  {' '}
                  ·{' '}
                  {new Intl.NumberFormat(undefined, {
                    style: 'currency',
                    currency: 'USD',
                    maximumFractionDigits: 6,
                  }).format(v.costUsd)}
                </small>
              )}
            </figcaption>
            <Button
              aria-pressed={base === v.id}
              onClick={() => {
                setBase(v.id);
                setDescription(v.description);
                setUsd(undefined);
              }}
            >
              {t('artwork.draw')}
            </Button>
            <Button onClick={() => perform('select', v.id)}>{t('artwork.select')}</Button>
          </figure>
        ))}
      </div>
    </details>
  );
}
