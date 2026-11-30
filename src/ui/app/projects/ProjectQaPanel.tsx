import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QA_LEVELS, type QaIssue } from '@core/project/qa';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { TaskProgress } from '../../feedback/TaskProgress';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { text } from '../../feedback/types';
import './ProjectQaPanel.css';

export function ProjectQaPanel({
  api,
  file,
  fps,
  onIssue,
  onBlock,
}: {
  api: VoxMotionApi;
  file: string;
  fps: number;
  onBlock: (blocked: boolean) => void;
  onIssue: (issue: QaIssue, fix: boolean) => void;
}) {
  const { t } = useTranslation();
  const run = useRunTask();
  const [taskId, setTaskId] = useState<string>();
  const [issues, setIssues] = useState<QaIssue[]>();
  const [failed, setFailed] = useState(false);
  const [scan, scanAgain] = useState(0);
  const task = useTask(taskId);

  useEffect(() => {
    let current = true;
    const operation = run({
      title: text('qa.title'),
      category: 'system',
      run: () => api.projectQa(file),
    });
    // Defer updating local state so the current scan owns the result after an unmount.
    queueMicrotask(() => {
      if (current) setTaskId(operation.id);
    });
    void operation.result.then(
      (reply) => {
        if (!current) return;
        setFailed(!reply.ok);
        setIssues(reply.ok ? reply.value : undefined);
        if (reply.ok) onBlock(reply.value.some(({ level }) => level === 'block'));
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [api, file, onBlock, run, scan]);

  return (
    <Card className="vm-qa">
      <header className="vm-script__actions">
        <h2>{t('qa.title')}</h2>
        <Button
          disabled={task?.status === 'running'}
          onClick={() => scanAgain((value) => value + 1)}
        >
          {t('qa.scan')}
        </Button>
      </header>
      {task?.visible && task.status === 'running' && (
        <TaskProgress task={task} compact canCancel={false} />
      )}
      {failed && <p role="alert">{t('qa.failed')}</p>}
      {issues?.length === 0 && <p role="status">{t('qa.clear')}</p>}
      {QA_LEVELS.map((level) => {
        const group = issues?.filter((issue) => issue.level === level);
        if (!group?.length) return null;
        return (
          <section className="vm-qa__group" key={level} data-level={level}>
            <h3>
              {t(`qa.level.${level}`)} <span>{group.length}</span>
            </h3>
            <ul>
              {group.map((issue) => (
                <li key={JSON.stringify(issue)}>
                  <span>
                    <strong>{t(`qa.issue.${issue.code}`)}</strong>
                    {issue.detail && <small>{issue.detail}</small>}
                  </span>
                  <time>{t('qa.time', { seconds: (issue.frame / fps).toFixed(2) })}</time>
                  <Button size="sm" onClick={() => onIssue(issue, false)}>
                    {t('qa.go')}
                  </Button>
                  {issue.fix && (
                    <Button size="sm" onClick={() => onIssue(issue, true)}>
                      {t('qa.fix')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </Card>
  );
}
