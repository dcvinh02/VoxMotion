import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppError, isErrorKind } from '@core/errors';
import { VIDEO_FORMAT_IDS, type VideoFormat } from '@core/project/formats';
import type { RenderProgress } from '../../../render/types';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { SegmentedControl } from '../../components/SegmentedControl';
import { useNotices } from '../../feedback/NoticeCenter';
import { useRunTask, useTasks } from '../../feedback/TaskContext';
import { text, type TextRef } from '../../feedback/types';

const FORMAT_NAMES = {
  '9:16': 'vertical',
  '16:9': 'landscape',
  '1:1': 'square',
  '4:5': 'portrait',
} as const satisfies Record<VideoFormat, string>;

function stepOf(p: RenderProgress): TextRef {
  switch (p.stage) {
    case 'preparing':
      return text('settingsPage.render.stepPreparing');
    case 'rendering':
      return text('settingsPage.render.stepRendering', {
        done: p.renderedFrames,
        total: p.totalFrames,
      });
    case 'encoding':
      return text('settingsPage.render.stepEncoding');
    case 'finishing':
      return text('settingsPage.render.stepFinishing');
  }
}

/** Renders the sample project in the background (task center) to prove the engine works. */
export function RenderTestCard({ api }: { api: VoxMotionApi }) {
  const { t } = useTranslation();
  const runTask = useRunTask();
  const notices = useNotices();
  const [format, setFormat] = useState<VideoFormat>('16:9');
  const running = useTasks().some(
    (task) => task.category === 'render' && task.status === 'running',
  );

  const start = () => {
    const handle = runTask({
      title: text('settingsPage.render.task', { format }),
      step: text('settingsPage.render.stepPreparing'),
      category: 'render',
      background: true,
      run: async (ctx) => {
        const stop = api.onRenderProgress((p) =>
          ctx.report({ progress: p.progress, step: stepOf(p) }),
        );
        const onAbort = () => void api.cancelRender();
        ctx.signal.addEventListener('abort', onAbort);
        try {
          const result = await api.renderDemo(format);
          if (!result.ok) {
            throw new AppError(
              isErrorKind(result.error.kind) ? result.error.kind : 'unknown',
              result.error.message,
            );
          }
          return result.value;
        } finally {
          stop();
          ctx.signal.removeEventListener('abort', onAbort);
        }
      },
    });
    handle.result.then(
      (value) =>
        notices.show({
          level: 'success',
          title: t('settingsPage.render.done.title'),
          reason: t('settingsPage.render.done.reason', {
            format: value.format,
            width: value.width,
            height: value.height,
          }),
          impact: t('settingsPage.render.done.impact'),
          actions: [
            {
              id: 'show',
              label: t('settingsPage.render.done.show'),
              primary: true,
              onClick: () => void api.showItemInFolder(value.output),
            },
            { id: 'close', label: t('settingsPage.render.done.close') },
          ],
        }),
      () => {
        // Failures and cancellation are shown in the task center.
      },
    );
  };

  return (
    <Card className="vm-settings__card" data-testid="settings-render">
      <div className="vm-settings__card-head">
        <span className="vm-settings__icon">
          <Icon name="film" size={22} />
        </span>
        <div>
          <h2 className="vm-settings__title">{t('settingsPage.render.title')}</h2>
          <p className="vm-settings__description">{t('settingsPage.render.description')}</p>
        </div>
      </div>
      <div className="vm-settings__actions">
        <SegmentedControl
          data-testid="render-format"
          label={t('settingsPage.render.formatLabel')}
          value={format}
          onChange={setFormat}
          options={VIDEO_FORMAT_IDS.map((id) => ({
            id,
            label: `${t(`home.formats.${FORMAT_NAMES[id]}`)} ${id}`,
          }))}
        />
        <Button
          variant="primary"
          icon={<Icon name="play" size={16} fill="currentColor" />}
          onClick={start}
          disabled={running}
          data-testid="render-start"
        >
          {t('settingsPage.render.start')}
        </Button>
      </div>
    </Card>
  );
}
