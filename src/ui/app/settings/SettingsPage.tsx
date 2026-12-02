import { PronunciationCard } from './PronunciationCard';
import { Slider } from '../../components/Slider';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AppError,
  isErrorKind,
  type BootstrapInfo,
  type DataInfo,
  type MoveProgress,
} from '@core/index';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { Switch } from '../../components/Switch';
import { InfoTip, Tooltip } from '../../components/Tooltip';
import { ConfirmDialog } from '../../feedback/ConfirmDialog';
import { HelpButton } from '../../feedback/HelpButton';
import { useNotices } from '../../feedback/NoticeCenter';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text, type TextRef } from '../../feedback/types';
import type { Preferences } from '../usePreferences';
import { routeHref } from '../routes';
import { SubtitleCard } from './SubtitleCard';
import { TypographyCard } from './TypographyCard';
import { VieNeuCard } from './VieNeuCard';
import { SceneTemplateCard } from './SceneTemplateCard';
import { MotionDemoCard } from './MotionDemoCard';
import { PaperDemoCard } from './PaperDemoCard';
import { RenderTestCard } from './RenderTestCard';
import './SettingsPage.css';

const UPCOMING = ['one', 'two', 'three'] as const;

/** Share of the progress bar for each phase of a data move. */
function moveProgress(p: MoveProgress): { progress: number | null; step: TextRef } {
  switch (p.phase) {
    case 'scan':
      return { progress: null, step: text('settingsPage.data.stepScan') };
    case 'copy':
      return {
        progress: p.totalBytes > 0 ? (p.copiedBytes / p.totalBytes) * 0.94 : 0,
        step: text('settingsPage.data.stepCopy', { file: p.currentFile ?? '' }),
      };
    case 'verify':
      return { progress: 0.96, step: text('settingsPage.data.stepVerify') };
    case 'cleanup':
      return { progress: 0.98, step: text('settingsPage.data.stepCleanup') };
  }
}

export interface SettingsPageProps {
  api: VoxMotionApi;
  preferences: Preferences;
  platform: BootstrapInfo['platform'];
}

export function SettingsPage({ api, preferences, platform }: SettingsPageProps) {
  const { t } = useTranslation();
  const notices = useNotices();
  const runTask = useRunTask();
  const [info, setInfo] = useState<DataInfo | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [moveTaskId, setMoveTaskId] = useState<string | null>(null);
  const moveTask = useTask(moveTaskId);

  useEffect(() => {
    let alive = true;
    void api.dataInfo().then((value) => {
      if (alive) setInfo(value);
    });
    return () => {
      alive = false;
    };
  }, [api]);

  const chooseFolder = async () => {
    const chosen = await api.chooseDataFolder({
      title: t('settingsPage.data.chooseTitle'),
      buttonLabel: t('settingsPage.data.chooseButton'),
    });
    if (chosen) setTarget(chosen);
  };

  const startMove = (destination: string) => {
    setTarget(null);
    const handle = runTask({
      title: text('settingsPage.data.task'),
      step: text('settingsPage.data.stepScan'),
      category: 'system',
      run: async (ctx) => {
        const stop = api.onDataMoveProgress((p) => ctx.report(moveProgress(p)));
        const onAbort = () => void api.cancelDataMove();
        ctx.signal.addEventListener('abort', onAbort);
        try {
          const result = await api.moveDataFolder(destination);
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
    setMoveTaskId(handle.id);
    handle.result.then(
      (value) => {
        setInfo((current) => (current ? { ...current, dataDir: value.dataDir } : current));
        notices.show({
          level: 'success',
          title: t('settingsPage.data.moved.title'),
          reason: t('settingsPage.data.moved.reason', { files: value.files }),
          impact: t('settingsPage.data.moved.impact', { path: value.dataDir }),
          actions: [
            {
              id: 'open',
              label: t('settingsPage.data.open'),
              primary: true,
              onClick: () => void api.openDataFolder(),
            },
          ],
        });
      },
      () => {
        // Failures and cancellation are shown by the task card below.
      },
    );
  };

  const shortcut = platform === 'darwin' ? '⌘⇧L' : 'Ctrl+Shift+L';

  return (
    <div className="vm-page vm-settings" data-testid="page-settings">
      <header className="vm-page__header vm-settings__header">
        <h1 className="vm-page__title">{t('nav.settings')}</h1>
        <p className="vm-page__description">{t('pages.settings.description')}</p>
        <Tooltip content={t('tooltips.settings.aiShortcut')} placement="bottom" align="end">
          <Button
            size="sm"
            className="vm-settings__ai-link"
            icon={<Icon name="sparkle" size={16} />}
            onClick={() => {
              window.location.hash = routeHref('ai');
            }}
          >
            {t('ai.title')}
          </Button>
        </Tooltip>
      </header>

      <Card className="vm-settings__card" data-testid="settings-data">
        <div className="vm-settings__card-head">
          <span className="vm-settings__icon">
            <Icon name="database" size={22} />
          </span>
          <div>
            <div className="vm-settings__title-row">
              <h2 className="vm-settings__title">{t('settingsPage.data.title')}</h2>
              <HelpButton topic="dataFolder" />
            </div>
            <p className="vm-settings__description">{t('settingsPage.data.description')}</p>
          </div>
        </div>
        <div className="vm-settings__path">
          <span className="vm-eyebrow">{t('settingsPage.data.current')}</span>
          <code className="vm-mono" data-testid="data-dir">
            {info?.dataDir ?? ''}
          </code>
        </div>
        <div className="vm-settings__actions">
          <Button icon={<Icon name="folder" size={18} />} onClick={() => void api.openDataFolder()}>
            {t('settingsPage.data.open')}
          </Button>
          <Button
            variant="secondary"
            icon={<Icon name="export" size={18} />}
            onClick={() => void chooseFolder()}
            disabled={moveTask?.status === 'running'}
            data-testid="data-change"
          >
            {t('settingsPage.data.change')}
          </Button>
        </div>
        {moveTask && (moveTask.visible || moveTask.status !== 'succeeded') ? (
          <TaskProgress
            task={moveTask}
            onErrorAction={(id) => id === 'chooseLocation' && void chooseFolder()}
          />
        ) : null}
      </Card>

      <RenderTestCard api={api} />
      <Card className="vm-settings__card">
        <Slider
          label={
            <>
              {t('settingsPage.audioLoudness')}
              <InfoTip
                content={t('tooltips.settings.loudness')}
                label={t('settingsPage.audioLoudness')}
                align="start"
              />
            </>
          }
          value={preferences.loudness}
          min={-24}
          max={-10}
          onChange={preferences.setLoudness}
          formatValue={(value) => `${value} LUFS`}
        />
      </Card>
      <PaperDemoCard preferences={preferences} />
      <MotionDemoCard />
      <SceneTemplateCard preferences={preferences} />
      <TypographyCard api={api} />
      <SubtitleCard api={api} preferences={preferences} />

      <Card className="vm-settings__card">
        <h2 className="vm-settings__title">{t('settingsPage.advanced.title')}</h2>
        <Switch
          label={t('settingsPage.advanced.logTab')}
          description={t('settingsPage.advanced.logTabHint', { shortcut })}
          checked={preferences.showLogTab}
          onChange={preferences.setShowLogTab}
          data-testid="toggle-log-tab"
        />
      </Card>

      <Card className="vm-settings__card">
        <h2 className="vm-settings__title">{t('settingsPage.upcomingTitle')}</h2>
        <ul className="vm-empty__list">
          {UPCOMING.map((key) => (
            <li key={key} className="vm-empty__item">
              <Icon name="sparkle" size={16} />
              {t(`pages.settings.upcoming.${key}`)}
            </li>
          ))}
        </ul>
      </Card>
      <VieNeuCard api={api} preferences={preferences} />
      <PronunciationCard api={api} />

      <ConfirmDialog
        open={target !== null}
        title={t('settingsPage.data.confirmTitle')}
        consequence={t('settingsPage.data.confirmConsequence', { path: target ?? '' })}
        confirmLabel={t('settingsPage.data.confirmAction')}
        reversible
        undoText={t('settingsPage.data.confirmUndo')}
        tone="default"
        onConfirm={() => target && startMove(target)}
        onCancel={() => setTarget(null)}
      />
    </div>
  );
}
