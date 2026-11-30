import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { VoxMotionApi } from '../../preload/api';
import { useRunTask, useTask } from '../feedback/TaskContext';
import { text } from '../feedback/types';
import { Button } from '../components/Button';
import { routeHref } from './routes';
import type { Preferences } from './usePreferences';

export function Welcome({
  api,
  preferences,
  route,
}: {
  api: VoxMotionApi;
  preferences: Preferences;
  route: string;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState(1);
  const run = useRunTask();
  const [taskId, setTaskId] = useState<string>();
  const busy = useTask(taskId)?.status === 'running';
  const [failed, setFailed] = useState(false);
  if (step > 4 || (route !== 'home' && !(step === 2 && route === 'ai'))) return null;
  async function act(finish: boolean) {
    setFailed(false);
    try {
      if (finish) {
        await api.updateSettings({ welcomeDone: true });
        setStep(5);
        window.location.hash = routeHref('projects');
      } else {
        const id = crypto.randomUUID();
        const task = run({
          title: text('libraryImport.package-in'),
          category: 'library',
          run: async ({ signal, report }) => {
            const stop = api.onImportProgress((p) => {
              if (p.id === id)
                report({
                  progress: p.total ? p.done / p.total : null,
                  step: text('libraryImport.progress', { count: p.done }),
                });
            });
            const cancel = () => void api.importCancel(id);
            signal.addEventListener('abort', cancel, { once: true });
            try {
              signal.throwIfAborted();
              return await api.importRun(id, { type: 'package-in' });
            } finally {
              stop();
              signal.removeEventListener('abort', cancel);
            }
          },
        });
        setTaskId(task.id);
        const result = await task.result;
        if (result.count) setStep(4);
      }
    } catch {
      setFailed(true);
    }
  }
  const titles = [
    'welcome.language',
    'welcome.providers',
    'welcome.library',
    'welcome.create',
  ] as const;
  return (
    <section className="vm-welcome" aria-label={t('welcome.title')}>
      <small>
        {t('welcome.title')} · {step}/4
      </small>
      <h2>{t(titles[step - 1]!)}</h2>
      {step === 1 && (
        <select
          aria-label={t('welcome.language')}
          value={preferences.language}
          onChange={(e) => preferences.setLanguage(e.target.value === 'vi' ? 'vi' : 'en')}
        >
          <option value="vi" lang="vi">
            {t('preferences.languageNames.vi')}
          </option>
          <option value="en" lang="en">
            {t('preferences.languageNames.en')}
          </option>
        </select>
      )}
      {step === 2 && (
        <>
          <p>{t('welcome.hint')}</p>
          <Button
            onClick={() => {
              window.location.hash = routeHref('ai');
            }}
          >
            {t('welcome.configure')}
          </Button>
        </>
      )}
      {step === 3 && (
        <Button disabled={busy} onClick={() => void act(false)}>
          {t('welcome.pack')}
        </Button>
      )}
      {step > 1 && (
        <Button
          disabled={busy}
          onClick={() => {
            setStep(step - 1);
            window.location.hash = routeHref('home');
          }}
        >
          {t('welcome.back')}
        </Button>
      )}
      <Button
        variant="primary"
        disabled={busy}
        onClick={() => {
          if (step === 4) void act(true);
          else {
            setStep(step + 1);
            window.location.hash = routeHref('home');
          }
        }}
      >
        {t(step === 4 ? 'welcome.create' : step === 3 ? 'welcome.empty' : 'welcome.next')}
      </Button>
      {failed && <p role="alert">{t('welcome.retry')}</p>}
    </section>
  );
}
