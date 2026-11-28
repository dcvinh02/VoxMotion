import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { normalizeSpeech } from '@core/speech/normalize';
import {
  pronunciationDictionary,
  pronunciationFile,
  pronunciationLayers,
  type PronunciationDictionary,
} from '@core/speech/pronunciation';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';
import './PronunciationCard.css';

interface Props {
  api: VoxMotionApi;
  entries: PronunciationDictionary;
  global?: PronunciationDictionary;
  disabled?: boolean;
  save: (entries: PronunciationDictionary) => Promise<void>;
}
export function PronunciationEditor({ api, entries, global, disabled, save }: Props) {
  const { t, i18n } = useTranslation();
  const [changes, setDraft] = useState<PronunciationDictionary>();
  const draft = changes ?? entries;
  const [sample, setSample] = useState('');
  const [language, setLanguage] = useState<'vi' | 'en'>(
    i18n.language.startsWith('vi') ? 'vi' : 'en',
  );
  const [status, setStatus] = useState<'saved' | 'exported' | 'imported'>();
  const [problem, setProblem] = useState<'invalid' | 'failed'>();
  const runTask = useRunTask();
  const [taskId, setTaskId] = useState<string>();
  const task = useTask(taskId);
  const saving = task?.status === 'running';
  const parsed = pronunciationDictionary.safeParse(draft);
  const dirty = JSON.stringify(entries) !== JSON.stringify(draft);
  function update(next: PronunciationDictionary) {
    setDraft(next);
    setStatus(undefined);
    setProblem(undefined);
  }
  async function store() {
    if (!parsed.success) {
      setProblem('invalid');
      return;
    }
    setProblem(undefined);
    const values = parsed.data;
    const operation = runTask({ title: text('pronunciation.save'), run: () => save(values) });
    setTaskId(operation.id);
    try {
      await operation.result;
      setDraft(undefined);
      setStatus('saved');
    } catch {
      setProblem('failed');
    }
  }
  return (
    <details className="vm-pronunciation">
      <summary>{t(global ? 'pronunciation.project' : 'pronunciation.global')}</summary>
      {task?.visible && task.status === 'running' && <TaskProgress task={task} compact />}
      <fieldset disabled={disabled || saving}>
        <legend>{t('pronunciation.entries')}</legend>
        {draft.map((entry, index) => (
          <div className="vm-pronunciation__row" key={index}>
            <label>
              {t('pronunciation.written')}
              <input
                aria-label={t('pronunciation.written')}
                value={entry.written}
                maxLength={100}
                onChange={(e) =>
                  update(
                    draft.map((item, i) =>
                      i === index ? { ...item, written: e.target.value } : item,
                    ),
                  )
                }
              />
            </label>
            <label>
              {t('pronunciation.spoken')}
              <input
                aria-label={t('pronunciation.spoken')}
                value={entry.spoken}
                maxLength={150}
                onChange={(e) =>
                  update(
                    draft.map((item, i) =>
                      i === index ? { ...item, spoken: e.target.value } : item,
                    ),
                  )
                }
              />
            </label>
            <label>
              {t('scriptPage.language')}
              <select
                value={entry.language}
                onChange={(e) =>
                  update(
                    draft.map((item, i) =>
                      i === index
                        ? { ...item, language: e.target.value as typeof entry.language }
                        : item,
                    ),
                  )
                }
              >
                <option value="all">{t('pronunciation.all')}</option>
                <option value="vi">{t('scriptPage.vi')}</option>
                <option value="en">{t('scriptPage.en')}</option>
              </select>
            </label>
            <Button size="sm" onClick={() => update(draft.filter((_, i) => i !== index))}>
              {t('pronunciation.remove')}
            </Button>
          </div>
        ))}
        <div className="vm-pronunciation__row">
          <Button
            size="sm"
            disabled={draft.length >= 500}
            onClick={() => update([...draft, { written: '', spoken: '', language }])}
          >
            {t('pronunciation.add')}
          </Button>
          <Button size="sm" disabled={!dirty} onClick={() => void store()}>
            {t('pronunciation.save')}
          </Button>
          <label>
            {t('pronunciation.import')}
            <input
              aria-label={t('pronunciation.import')}
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                if (file.size > 700_000) {
                  setProblem('invalid');
                  return;
                }
                void file.text().then(
                  (content) => {
                    try {
                      const incoming = pronunciationFile.parse(JSON.parse(content));
                      update(incoming.entries);
                      setStatus('imported');
                    } catch {
                      setProblem('invalid');
                    }
                  },
                  () => setProblem('failed'),
                );
              }}
            />
          </label>
          <Button
            size="sm"
            disabled={!parsed.success}
            onClick={() => {
              if (!parsed.success) return;
              void api.pronunciationExport(parsed.data).then(
                (result) => {
                  if (result.ok && result.data) {
                    setProblem(undefined);
                    setStatus('exported');
                  } else if (!result.ok) setProblem('failed');
                },
                () => setProblem('failed'),
              );
            }}
          >
            {t('pronunciation.export')}
          </Button>
        </div>
        {problem && <p role="alert">{t(`pronunciation.${problem}`)}</p>}
        {status && <p role="status">{t(`pronunciation.${status}`)}</p>}
        <div className="vm-pronunciation__row">
          <label>
            {t('pronunciation.sample')}
            <input value={sample} maxLength={800} onChange={(e) => setSample(e.target.value)} />
          </label>
          <label>
            {t('pronunciation.previewLanguage')}
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value === 'vi' ? 'vi' : 'en')}
            >
              <option value="vi">{t('scriptPage.vi')}</option>
              <option value="en">{t('scriptPage.en')}</option>
            </select>
          </label>
        </div>
        {sample && (
          <output>
            {
              normalizeSpeech(
                sample,
                language,
                pronunciationLayers(global ?? [], parsed.data ?? entries),
              ).spoken
            }
          </output>
        )}
      </fieldset>
    </details>
  );
}

export function PronunciationCard({ api }: { api: VoxMotionApi }) {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<PronunciationDictionary>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void api.getBootstrap().then(
      (value) => {
        if (active) setEntries(value.settings.pronunciation);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [api]);
  return (
    <Card>
      <h2>{t('pronunciation.title')}</h2>
      {failed && <p role="alert">{t('pronunciation.failed')}</p>}
      {entries && (
        <PronunciationEditor
          api={api}
          entries={entries}
          save={async (values) => {
            const updated = await api.updateSettings({ pronunciation: values });
            setEntries(updated.pronunciation);
          }}
        />
      )}
    </Card>
  );
}
