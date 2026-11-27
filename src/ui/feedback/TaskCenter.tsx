import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ErrorActionId } from '@core/errors';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { HelpButton } from './HelpButton';
import { PaperLoader } from './PaperLoader';
import { useTaskManager, useTasks, type UiTask } from './TaskContext';
import { TaskProgress } from './TaskProgress';
import './TaskCenter.css';

/** How long a finished task stays in the task center. */
export const SUCCEEDED_VISIBLE_MS = 6000;

export interface TaskCenterProps {
  onErrorAction?: (id: ErrorActionId, task: UiTask) => void;
}

/** Corner panel listing background tasks. Appears once a background task has run for 0.5 s. */
export function TaskCenter({ onErrorAction }: TaskCenterProps) {
  const { t } = useTranslation();
  const manager = useTaskManager();
  const tasks = useTasks().filter((task) => task.background && task.visible);
  const [open, setOpen] = useState(true);
  const succeededIds = tasks
    .filter((task) => task.status === 'succeeded')
    .map((task) => task.id)
    .join(',');

  // Finished tasks leave by themselves after a moment, so the panel does not cover the page.
  useEffect(() => {
    if (!succeededIds) return;
    const timer = setTimeout(() => {
      for (const id of succeededIds.split(',')) manager.dismiss(id);
    }, SUCCEEDED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [succeededIds, manager]);

  if (tasks.length === 0) return null;

  const running = tasks.filter((task) => task.status === 'running').length;
  const finished = tasks.length - running;

  return (
    <aside className="vm-taskcenter" aria-label={t('tasks.center')} data-testid="task-center">
      {open ? (
        <div className="vm-taskcenter__panel">
          <header className="vm-taskcenter__header">
            <h2 className="vm-taskcenter__title">{t('tasks.center')}</h2>
            <HelpButton topic="taskCenter" />
            <span className="vm-taskcenter__spacer" />
            {finished > 0 ? (
              <Button size="sm" variant="ghost" onClick={() => manager.clearFinished()}>
                {t('tasks.clearFinished')}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              icon={<Icon name="chevronDown" size={16} />}
              aria-label={t('tasks.collapse')}
              onClick={() => setOpen(false)}
            />
          </header>
          <div className="vm-taskcenter__list">
            {tasks.map((task) => (
              <TaskProgress key={task.id} task={task} compact onErrorAction={onErrorAction} />
            ))}
          </div>
        </div>
      ) : null}
      <button
        type="button"
        className="vm-taskcenter__pill"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        data-testid="task-center-toggle"
      >
        {running > 0 ? <PaperLoader size="sm" /> : <Icon name="tasks" size={18} />}
        <span>{running > 0 ? t('tasks.running', { count: running }) : t('tasks.idle')}</span>
        <Icon name={open ? 'chevronDown' : 'chevronUp'} size={16} />
      </button>
    </aside>
  );
}
