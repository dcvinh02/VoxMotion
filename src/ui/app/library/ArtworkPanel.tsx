import { AiAction } from '../ai/AiAction';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { VoxMotionApi } from '../../../preload/api';
import { useRunTask } from '../../feedback/TaskContext';
import { Button } from '../../components/Button';
import { text } from '../../feedback/types';
export function ArtworkPanel({
  api,
  initialDescription = '',
  onStaged,
}: {
  api: VoxMotionApi;
  initialDescription?: string;
  onStaged?: () => void;
}) {
  const { t } = useTranslation(),
    run = useRunTask();
  const [description, setDescription] = useState(initialDescription),
    [base, setBase] = useState<string>(),
    [note, setNote] = useState(''),
    [usd, setUsd] = useState<number>(),
    [versions, setVersions] = useState<
      { id: string; png: string; note?: string; costUsd?: number; description: string }[]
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
        else setVersions(r.data.versions);
        if (action === 'select') onStaged?.();
      },
      () => {
        setError(t('ai.errors.response'));
      },
    );
  }
  return (
    <details
      className="vm-artwork"
      onToggle={(e) => {
        if (e.currentTarget.open) perform('list');
      }}
    >
      <summary>{t('artwork.title')}</summary>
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
      <AiAction job="draw" disabled={!description.trim()} onClick={() => perform('quote')}>
        {t('artwork.quote')}
      </AiAction>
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
        {versions
          .filter((v) => !initialDescription || v.description === description)
          .map((v) => (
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
