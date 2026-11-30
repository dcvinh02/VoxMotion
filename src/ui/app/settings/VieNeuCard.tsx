import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppError, isErrorKind, type TtsSource, type VieNeuStatus } from '@core/index';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { ConfirmDialog } from '../../feedback/ConfirmDialog';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';
import type { Preferences } from '../usePreferences';

export function VieNeuCard({ api, preferences }: { api: VoxMotionApi; preferences: Preferences }) {
  const { t } = useTranslation();
  const runTask = useRunTask();
  const [status, setStatus] = useState<VieNeuStatus | null>(null);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const task = useTask(taskId);
  const active = task?.status === 'running';

  useEffect(() => {
    let alive = true;
    void api.vieneuStatus().then(
      (value) => {
        if (alive) setStatus(value);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [api]);

  function startInstall() {
    const handle = runTask({
      title: text('vieneu.taskInstall'),
      step: text('vieneu.phase.venv'),
      category: 'system',
      run: async (ctx) => {
        const stop = api.onVieNeuProgress((p) => {
          ctx.report({
            progress: p.fraction,
            step: text(`vieneu.phase.${p.phase}`),
          });
        });
        const onAbort = () => void api.vieneuCancel();
        ctx.signal.addEventListener('abort', onAbort);
        try {
          const result = await api.vieneuInstall();
          if (!result.ok) {
            const kind = isErrorKind(result.error.kind) ? result.error.kind : 'unknown';
            throw new AppError(kind, result.error.message);
          }
          return result.value;
        } finally {
          stop();
          ctx.signal.removeEventListener('abort', onAbort);
        }
      },
    });
    setTaskId(handle.id);
    void handle.result.then(
      (next) => setStatus(next),
      () => void api.vieneuStatus().then(setStatus, () => undefined),
    );
  }

  function movePriority(index: number, delta: number) {
    const target = index + delta;
    const list = [...preferences.ttsPriority];
    if (target < 0 || target >= list.length) return;
    const [item] = list.splice(index, 1);
    if (!item) return;
    list.splice(target, 0, item);
    preferences.setTtsPriority(list);
  }

  return (
    <Card className="vm-settings__card" data-testid="settings-vieneu">
      <div className="vm-settings__card-head">
        <span className="vm-settings__icon">
          <Icon name="sparkle" size={22} />
        </span>
        <div>
          <h2 className="vm-settings__title">{t('vieneu.title')}</h2>
          <p className="vm-settings__description">{t('vieneu.description')}</p>
        </div>
      </div>

      <div className="vm-vieneu__status">
        <span
          className={status?.installed ? 'vm-pill vm-pill--ok' : 'vm-pill vm-pill--muted'}
          data-testid="vieneu-state"
        >
          {status?.installed ? t('vieneu.installed') : t('vieneu.notInstalled')}
        </span>
        {status?.installed && status.version && (
          <span className="vm-meta-note">{t('vieneu.version', { version: status.version })}</span>
        )}
        {!status?.installed && (
          <span className="vm-meta-note">
            {t('vieneu.sizeNote', { sizeMb: status?.sizeMb ?? 650 })}
          </span>
        )}
      </div>

      {status && !status.pythonFound && !status.installed && (
        <p className="vm-meta-warn" role="status">
          {t('vieneu.pythonMissing')}
        </p>
      )}

      <div className="vm-settings__actions">
        {!status?.installed ? (
          <Button
            data-testid="vieneu-install"
            disabled={active || status?.pythonFound === false}
            onClick={startInstall}
          >
            {t('vieneu.install', { sizeMb: status?.sizeMb ?? 650 })}
          </Button>
        ) : (
          <Button
            variant="secondary"
            data-testid="vieneu-uninstall"
            disabled={active}
            onClick={() => setConfirmRemove(true)}
          >
            {t('vieneu.uninstall')}
          </Button>
        )}
      </div>

      {task && (task.visible || task.status !== 'succeeded') && <TaskProgress task={task} />}

      <div className="vm-vieneu__priority">
        <h3 className="vm-vieneu__subhead">{t('vieneu.priorityTitle')}</h3>
        <p className="vm-settings__description">{t('vieneu.priorityDescription')}</p>
        <ol className="vm-priority-list" data-testid="tts-priority-list">
          {preferences.ttsPriority.map((source: TtsSource, index) => (
            <li key={source} className="vm-priority-item">
              <span className="vm-priority-rank">{index + 1}</span>
              <span className="vm-priority-name">{t(`vieneu.source.${source}`)}</span>
              {source === 'vieneu' && (
                <span className="vm-pill vm-pill--subtle">
                  {status?.installed ? t('vieneu.localBadge') : t('vieneu.notInstalled')}
                </span>
              )}
              <div className="vm-priority-controls">
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t('vieneu.moveUp')}
                  disabled={index === 0}
                  onClick={() => movePriority(index, -1)}
                >
                  ↑
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t('vieneu.moveDown')}
                  disabled={index === preferences.ttsPriority.length - 1}
                  onClick={() => movePriority(index, 1)}
                >
                  ↓
                </Button>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <ConfirmDialog
        open={confirmRemove}
        title={t('vieneu.uninstallTitle')}
        consequence={t('vieneu.uninstallConfirm')}
        confirmLabel={t('vieneu.uninstall')}
        reversible={false}
        tone="danger"
        onConfirm={() => {
          setConfirmRemove(false);
          void api.vieneuUninstall().then(setStatus, () => undefined);
        }}
        onCancel={() => setConfirmRemove(false)}
      />
    </Card>
  );
}
