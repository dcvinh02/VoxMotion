import { useTranslation } from 'react-i18next';
import type { ErrorActionId } from '@core/errors';
import { Button } from '../components/Button';
import { cx } from '../components/cx';
import { Icon } from '../components/Icon';
import { formatDuration } from './formatDuration';
import { toFriendlyError } from './friendlyError';
import { Notice } from './Notice';
import { PaperLoader } from './PaperLoader';
import { ProgressBar } from './ProgressBar';
import { useTaskManager, type UiTask } from './TaskContext';
import { translate, type TextRef } from './types';
import './TaskProgress.css';

export interface TaskProgressProps {
  task: UiTask;
  compact?: boolean;
  canCancel?: boolean;
  /** Handles error actions other than retry/dismiss (e.g. open Settings). */
  onErrorAction?: (id: ErrorActionId, task: UiTask) => void;
  className?: string;
}

/** Progress of one task: %, current step, time left and Cancel; or the paper animation. */
export function TaskProgress({
  task,
  compact,
  canCancel = true,
  onErrorAction,
  className,
}: TaskProgressProps) {
  const { t, i18n } = useTranslation();
  const manager = useTaskManager();
  const label = (ref: TextRef | null) => (ref ? translate(t, ref.key, ref.values) : '');
  const title = label(task.title);
  const percent = task.progress === null ? null : Math.round(task.progress * 100);
  const eta =
    task.etaMs === null
      ? t('tasks.estimating')
      : t('tasks.eta', { time: formatDuration(task.etaMs, i18n.language) });

  if (task.status === 'failed') {
    const friendly = toFriendlyError(task.error, t, {
      onAction: (id) => {
        if (id === 'retry') manager.retry(task.id);
        else if (id === 'dismiss') manager.dismiss(task.id);
        else onErrorAction?.(id, task);
      },
    });
    return (
      <div
        className={cx('vm-task', 'vm-task--failed', className)}
        data-testid="task"
        data-status={task.status}
      >
        <p className="vm-task__title">{title}</p>
        <Notice {...friendly} compact onClose={() => manager.dismiss(task.id)} />
      </div>
    );
  }

  const running = task.status === 'running';
  return (
    <div
      className={cx('vm-task', compact && 'vm-task--compact', `vm-task--${task.status}`, className)}
      data-testid="task"
      data-status={task.status}
    >
      <div className="vm-task__head">
        {running && percent === null ? <PaperLoader size="sm" /> : null}
        {task.status === 'succeeded' ? (
          <span className="vm-task__badge vm-task__badge--ok">
            <Icon name="check" size={14} />
          </span>
        ) : null}
        <div className="vm-task__heading">
          <p className="vm-task__title">{title}</p>
          <p className="vm-task__step" data-testid="task-step">
            {running ? label(task.step) || t('tasks.working') : t(`tasks.status.${task.status}`)}
          </p>
        </div>
        {running && percent !== null ? (
          <span className="vm-task__percent vm-mono" data-testid="task-percent">
            {t('tasks.percent', { value: percent })}
          </span>
        ) : null}
      </div>

      {running ? (
        <>
          <ProgressBar
            value={task.progress}
            label={title}
            valueText={
              percent === null
                ? t('tasks.working')
                : `${t('tasks.percent', { value: percent })}, ${eta}`
            }
          />
          <div className="vm-task__foot">
            <span className="vm-task__eta" data-testid="task-eta">
              {percent === null ? t('tasks.working') : eta}
            </span>
            {canCancel && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => manager.cancel(task.id)}
                data-testid="task-cancel"
              >
                {t('tasks.cancel')}
              </Button>
            )}
          </div>
        </>
      ) : (
        <div className="vm-task__foot vm-task__foot--end">
          {task.status === 'cancelled' ? (
            <Button size="sm" variant="secondary" onClick={() => manager.retry(task.id)}>
              {t('tasks.retry')}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => manager.dismiss(task.id)}>
            {t('tasks.dismiss')}
          </Button>
        </div>
      )}
    </div>
  );
}
