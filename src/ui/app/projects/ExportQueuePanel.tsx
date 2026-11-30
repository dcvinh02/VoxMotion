import { Dialog } from '../../components/Dialog';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  defaultExportPreset,
  exportPreset,
  exportPresets,
  exportSize,
  exportStem,
  type ExportPreset,
  type QueueCommand,
  type QueueState,
} from '@core/project/exportQueue';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Input } from '../../components/Input';
import './ExportQueuePanel.css';

export function ExportQueuePanel({
  api,
  file,
  title,
  disabled,
}: {
  api: VoxMotionApi;
  file: string;
  title: string;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const [state, setState] = useState<QueueState>();
  const [preset, setPreset] = useState<ExportPreset>(defaultExportPreset);
  const [saved, setSaved] = useState<ExportPreset[]>(() => {
    try {
      return exportPreset.array().parse(JSON.parse(localStorage.getItem('export-presets') ?? '[]'));
    } catch {
      return [];
    }
  });
  const [selected, setSelected] = useState<ExportPreset[]>([]);
  const [template, setTemplate] = useState('{project}-{preset}-{resolution}-{version}');
  const [directory, setDirectory] = useState('');
  const [defaultDirectory, setDefaultDirectory] = useState(
    () => localStorage.getItem('export-default-folder') ?? '',
  );
  const [collision, setCollision] = useState<'number' | 'overwrite'>('number');
  const [confirmation, setConfirmation] = useState<{
    command: QueueCommand;
    plan: NonNullable<QueueState['plan']>;
  }>();
  const [error, setError] = useState('');
  const [date, setDate] = useState(() => new Date());
  const update = useCallback(
    async (command: QueueCommand) => {
      try {
        const result = await api.exportQueue(command);
        if (result.ok) {
          setState(result.data);
          return result.data;
        }
        setError(t(`ai.errors.${result.error}`));
      } catch {
        setError(t('flow.failed'));
      }
    },
    [api, t],
  );
  useEffect(() => {
    const initial = setTimeout(() => void update({ action: 'list' }), 0);
    const timer = setInterval(() => void update({ action: 'list' }), 750);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [update]);
  const set = <K extends keyof ExportPreset>(key: K, value: ExportPreset[K]) =>
    setPreset((old) => ({ ...old, [key]: value }));
  const targets = selected.length ? selected : [preset];
  const size = exportSize(preset);
  return (
    <details className="vm-export-queue">
      <summary>{t('exportQueue.title')}</summary>
      <div className="vm-export-queue__fields">
        <label>
          {t('exportQueue.preset')}
          <select
            defaultValue=""
            onChange={(e) => {
              const candidate = [...exportPresets, ...saved][Number(e.target.value)];
              if (candidate) setPreset(candidate);
            }}
          >
            <option value="">{t('scriptPage.choose')}</option>
            {[...exportPresets, ...saved].map((item, index) => (
              <option value={index} key={index}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <Input
          label={t('exportQueue.name')}
          value={preset.name}
          maxLength={80}
          onChange={(e) => set('name', e.target.value)}
        />
        <label>
          {t('flow.format')}
          <select
            value={preset.ratio}
            onChange={(e) => set('ratio', e.target.value as ExportPreset['ratio'])}
          >
            {(['9:16', '16:9', '1:1', '4:5', 'custom'] as const).map((value) => (
              <option key={value} value={value}>
                {value === 'custom' ? t('exportQueue.custom') : value}
              </option>
            ))}
          </select>
        </label>
        {preset.ratio === 'custom' ? (
          <>
            <Input
              label={t('exportQueue.width')}
              type="number"
              value={preset.width}
              min={16}
              max={7680}
              onChange={(e) => set('width', Number(e.target.value))}
            />
            <Input
              label={t('exportQueue.height')}
              type="number"
              value={preset.height}
              min={16}
              max={7680}
              onChange={(e) => set('height', Number(e.target.value))}
            />
          </>
        ) : (
          <label>
            {t('exportQueue.resolution')}
            <select
              value={preset.resolution}
              onChange={(e) =>
                set('resolution', Number(e.target.value) as ExportPreset['resolution'])
              }
            >
              {[720, 1080, 1440, 2160].map((value) => (
                <option key={value} value={value}>
                  {value === 2160 ? '4K' : value + 'p'}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t('exportQueue.fps')}
          <select
            value={preset.fps}
            onChange={(e) => set('fps', Number(e.target.value) as ExportPreset['fps'])}
          >
            {[24, 25, 30, 60].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          {t('exportQueue.container')}
          <select
            value={preset.format}
            onChange={(e) => {
              const format = e.target.value as ExportPreset['format'];
              setPreset((old) => ({
                ...old,
                format,
                codec:
                  format === 'webm'
                    ? 'vp9'
                    : old.codec === 'vp9' || (format === 'mp4' && old.codec === 'prores')
                      ? 'h264'
                      : old.codec,
              }));
            }}
          >
            {(['mp4', 'mov', 'webm', 'gif', 'png', 'm4a'] as const).map((value) => (
              <option value={value} key={value}>
                {t(`exportQueue.${value}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('exportQueue.codec')}
          <select
            value={preset.codec}
            disabled={!['mp4', 'mov', 'webm'].includes(preset.format)}
            onChange={(e) => set('codec', e.target.value as ExportPreset['codec'])}
          >
            {(preset.format === 'webm'
              ? ['vp9']
              : preset.format === 'mov'
                ? ['h264', 'h265', 'prores']
                : ['h264', 'h265']
            ).map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <Input
          label={t('exportQueue.quality')}
          type="number"
          min={0}
          max={51}
          value={preset.quality}
          onChange={(e) => set('quality', Number(e.target.value))}
        />
        <Input
          label={t('exportQueue.videoKbps')}
          type="number"
          min={0}
          max={100000}
          value={preset.videoKbps}
          onChange={(e) => set('videoKbps', Number(e.target.value))}
        />
        <Input
          label={t('exportQueue.audioKbps')}
          type="number"
          min={64}
          max={320}
          value={preset.audioKbps}
          onChange={(e) => set('audioKbps', Number(e.target.value))}
        />
        <Input
          label={t('exportQueue.lufs')}
          type="number"
          min={-24}
          max={-10}
          value={preset.lufs}
          onChange={(e) => set('lufs', Number(e.target.value))}
        />
        <label>
          {t('cut.subtitles')}
          <select
            value={preset.subtitles}
            onChange={(e) => set('subtitles', e.target.value as ExportPreset['subtitles'])}
          >
            {(['burn', 'sidecar', 'none'] as const).map((value) => (
              <option value={value} key={value}>
                {t(`exportQueue.${value}`)}
              </option>
            ))}
          </select>
        </label>
        <Input
          label={t('exportQueue.presetDirectory')}
          value={preset.directory ?? ''}
          onChange={(e) => set('directory', e.target.value || undefined)}
        />
      </div>
      <div className="vm-export-queue__actions">
        <Button
          onClick={() => {
            const parsed = exportPreset.safeParse(preset);
            if (!parsed.success) {
              setError(t('cut.invalid'));
              return;
            }
            const next = [...saved.filter((item) => item.name !== preset.name), parsed.data];
            localStorage.setItem('export-presets', JSON.stringify(next));
            setSaved(next);
          }}
        >
          {t('exportQueue.save')}
        </Button>
        <Button
          disabled={!exportPreset.safeParse(preset).success || selected.length >= 20}
          onClick={() => setSelected((old) => [...old, preset])}
        >
          {t('exportQueue.select')}
        </Button>
      </div>
      {selected.length > 0 && (
        <ul>
          {selected.map((item, index) => (
            <li key={index}>
              {item.name} · {item.format.toUpperCase()}{' '}
              <Button onClick={() => setSelected((old) => old.filter((_, i) => i !== index))}>
                {t('scriptPage.remove')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="vm-export-queue__fields">
        <Input
          label={t('exportQueue.template')}
          value={template}
          maxLength={200}
          onChange={(e) => {
            setTemplate(e.target.value);
            setDate(new Date());
          }}
        />
        <Input
          label={t('exportQueue.directory')}
          value={directory}
          onChange={(e) => setDirectory(e.target.value)}
        />
        <label>
          {t('exportQueue.collision')}
          <select
            value={collision}
            onChange={(e) => setCollision(e.target.value as typeof collision)}
          >
            <option value="number">{t('exportQueue.number')}</option>
            <option value="overwrite">{t('exportQueue.overwrite')}</option>
          </select>
        </label>
        <Input
          label={t('exportQueue.parallel')}
          type="number"
          min={1}
          max={8}
          value={state?.concurrency ?? 1}
          onChange={(e) => {
            const count = e.target.valueAsNumber;
            if (Number.isInteger(count) && count >= 1 && count <= 8)
              void update({ action: 'concurrency', count });
          }}
        />
      </div>
      <div className="vm-export-queue__actions">
        <Button
          onClick={() =>
            void update({ action: 'directory' }).then((result) => {
              if (result?.directory) setDirectory(result.directory);
            })
          }
        >
          {t('exportQueue.chooseDirectory')}
        </Button>
        <Button
          onClick={() => {
            const next = directory.trim();
            localStorage.setItem('export-default-folder', next);
            setDefaultDirectory(next);
          }}
        >
          {t('exportQueue.saveDirectory')}
        </Button>
        <Button
          disabled={
            disabled || !file || !targets.every((item) => exportPreset.safeParse(item).success)
          }
          onClick={() => {
            setError('');
            const command = {
              action: 'add' as const,
              file,
              presets: targets.map((item) => ({
                ...item,
                directory: item.directory || defaultDirectory || undefined,
              })),
              template,
              directory: directory || undefined,
              collision,
              timestamp: date.toISOString(),
            };
            void update({ ...command, action: 'plan' }).then((result) => {
              if (result?.plan?.some((item) => item.collision))
                setConfirmation({ command, plan: result.plan });
              else if (result) void update(command);
            });
          }}
        >
          {t('exportQueue.add')}
        </Button>
      </div>
      {confirmation && (
        <Dialog open onClose={() => setConfirmation(undefined)} title={t('exportQueue.duplicate')}>
          <ul>
            {confirmation.plan.map((item) => (
              <li key={item.output}>{item.output}</li>
            ))}
          </ul>
          <Button
            onClick={() => {
              void update(confirmation.command);
              setConfirmation(undefined);
            }}
          >
            {t('exportQueue.add')}
          </Button>
        </Dialog>
      )}
      {defaultDirectory && (
        <p>
          {t('exportQueue.defaultDirectory')} · {defaultDirectory}
        </p>
      )}
      <p>
        {size.width} × {size.height}
      </p>
      <ul>
        {targets.map((item, index) => (
          <li key={index}>
            {exportStem(template, title, item, date, index + 1)}
            {item.format === 'png' ? '' : '.' + item.format}
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
      <ul className="vm-export-queue__jobs">
        {state?.rows.map((row) => (
          <li key={row.id}>
            <strong>
              {row.project} · {row.preset}
            </strong>
            <span>
              {t(`exportQueue.${row.status}`)} · {Math.round(row.progress * 100)}%
            </span>
            <span>{row.output}</span>
            {row.error && <p role="alert">{row.error}</p>}
            <div className="vm-export-queue__actions">
              {['queued', 'running'].includes(row.status) && (
                <Button onClick={() => void update({ action: 'pause', id: row.id })}>
                  {t('exportQueue.pause')}
                </Button>
              )}
              {['queued', 'paused', 'running'].includes(row.status) && (
                <Button onClick={() => void update({ action: 'cancel', id: row.id })}>
                  {t('common.cancel')}
                </Button>
              )}
              {['paused', 'failed', 'cancelled'].includes(row.status) && (
                <Button onClick={() => void update({ action: 'retry', id: row.id })}>
                  {t('exportQueue.retry')}
                </Button>
              )}
              {row.status === 'queued' && (
                <Button onClick={() => void update({ action: 'prioritize', id: row.id })}>
                  {t('exportQueue.prioritize')}
                </Button>
              )}
              {row.status === 'done' && (
                <Button onClick={() => void api.showItemInFolder(row.output)}>
                  {t('exportQueue.reveal')}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
