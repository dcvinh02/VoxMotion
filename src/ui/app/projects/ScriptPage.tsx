import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  scriptBrief,
  type ScriptBrief,
  type ScriptQuote,
  type ScriptRun,
} from '@core/project/scriptDraft';
import { DEFAULT_SCENE_SUGGESTIONS } from '@core/project/sceneTemplates';
import type { AiError } from '@core/ai';
import type { VoxMotionApi } from '../../../preload/api';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';
import { routeHref } from '../routes';
import './ScriptPage.css';

const emptyFact = { title: '', content: '', source: '' };
const fields = ['topic', 'purpose', 'audience', 'tone'] as const;

export function ScriptPage({ api }: { api: VoxMotionApi }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('vi') ? 'vi' : 'en';
  const [brief, setBrief] = useState<ScriptBrief>({
    topic: '',
    purpose: '',
    audience: '',
    tone: '',
    seconds: 18,
    language: lang,
    sources: [],
  });
  const [quote, setQuote] = useState<ScriptQuote>();
  const [result, setResult] = useState<ScriptRun>();
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});
  useEffect(() => {
    if (!result) return;
    let active = true;
    const ids = [
      ...new Set(
        result.scenes.flatMap((scene) =>
          scene.matches.flatMap((match) => (match ? [match.id] : [])),
        ),
      ),
    ];
    async function load() {
      for (const id of ids) {
        if (!active) break;
        const data = await api.libraryThumbnail(id).catch(() => '');
        if (active && data) setThumbnails((previous) => ({ ...previous, [id]: data }));
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [api, result]);
  const [error, setError] = useState<AiError>();
  const [taskId, setTaskId] = useState<string>();
  const runTask = useRunTask();
  const task = useTask(taskId);
  const busy = task?.status === 'running';
  function change(next: ScriptBrief) {
    setBrief(next);
    setQuote(undefined);
    setError(undefined);
  }
  function generate() {
    const accepted = quote;
    if (!accepted) return;
    setError(undefined);
    setQuote(undefined);
    const operation = runTask({
      title: text('scriptPage.generating'),
      category: 'ai',
      run: () => api.scriptRun(brief, accepted.usd),
    });
    setTaskId(operation.id);
    void operation.result.then(
      (value) => {
        if (value.ok) setResult(value.data);
        else setError(value.error);
      },
      () => undefined,
    );
  }
  return (
    <div className="vm-page vm-script" data-testid="page-projects">
      <header className="vm-page__header">
        <h1 className="vm-page__title">{t('nav.projects')}</h1>
      </header>
      <Card>
        <h2>{t('scriptPage.title')}</h2>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!scriptBrief.safeParse(brief).success) {
              setError('invalid');
              return;
            }
            setQuote(undefined);
            setError(undefined);
            void api.scriptQuote(brief).then(
              (value) => (value.ok ? setQuote(value.data) : setError(value.error)),
              () => setError('storage'),
            );
          }}
        >
          <fieldset disabled={busy}>
            <div className="vm-script__grid">
              {fields.map((field) => (
                <label key={field}>
                  {t(`scriptPage.${field}`)}
                  <input
                    required
                    maxLength={300}
                    value={brief[field]}
                    onChange={(e) => change({ ...brief, [field]: e.target.value })}
                  />
                </label>
              ))}
              <label>
                {t('scriptPage.seconds')}
                <input
                  required
                  type="number"
                  min="6"
                  max="120"
                  value={brief.seconds || ''}
                  onChange={(e) => change({ ...brief, seconds: Number(e.target.value) })}
                />
              </label>
              <label>
                {t('scriptPage.language')}
                <select
                  value={brief.language}
                  onChange={(e) =>
                    change({ ...brief, language: e.target.value === 'vi' ? 'vi' : 'en' })
                  }
                >
                  <option value="vi">{t('scriptPage.vi')}</option>
                  <option value="en">{t('scriptPage.en')}</option>
                </select>
              </label>
            </div>
            <h3>{t('scriptPage.facts')}</h3>
            <label>
              {t('scriptPage.suggestion')}
              <select
                value={brief.field ?? ''}
                onChange={(e) => change({ ...brief, field: e.target.value || undefined })}
              >
                <option value="">{t('scriptPage.choose')}</option>
                {DEFAULT_SCENE_SUGGESTIONS.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.label[lang]}
                  </option>
                ))}
              </select>
            </label>
            {brief.sources.map((fact, i) => (
              <fieldset key={i} className="vm-script__fact">
                {(['title', 'content', 'source'] as const).map((key) => (
                  <label key={key}>
                    {t(`scriptPage.fact.${key}`)}
                    {key === 'content' ? (
                      <textarea
                        required
                        maxLength={1600}
                        rows={3}
                        value={fact[key]}
                        onChange={(e) =>
                          change({
                            ...brief,
                            sources: brief.sources.map((f, index) =>
                              index === i ? { ...f, [key]: e.target.value } : f,
                            ),
                          })
                        }
                      />
                    ) : (
                      <input
                        required={key === 'title'}
                        maxLength={key === 'title' ? 300 : 500}
                        value={fact[key]}
                        onChange={(e) =>
                          change({
                            ...brief,
                            sources: brief.sources.map((f, index) =>
                              index === i ? { ...f, [key]: e.target.value } : f,
                            ),
                          })
                        }
                      />
                    )}
                  </label>
                ))}
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    change({ ...brief, sources: brief.sources.filter((_, index) => i !== index) })
                  }
                >
                  {t('scriptPage.remove')}
                </Button>
              </fieldset>
            ))}
            <div className="vm-script__actions">
              <Button
                type="button"
                disabled={brief.sources.length >= 12}
                onClick={() => change({ ...brief, sources: [...brief.sources, emptyFact] })}
              >
                {t('scriptPage.add')}
              </Button>
              <Button type="submit">{t('scriptPage.estimate')}</Button>
            </div>
          </fieldset>
        </form>
        {quote && (
          <div className="vm-script__actions">
            <p>
              {t('scriptPage.quoted', {
                usd: quote.usd.toFixed(4),
                vnd: Math.ceil(quote.vnd).toLocaleString(lang),
              })}
            </p>
            <Button onClick={generate}>{t('scriptPage.generate')}</Button>
          </div>
        )}
        {error && (
          <p role="alert">
            {t(`ai.errors.${error}`)}{' '}
            {(['missingKey', 'budget', 'price'] as const).some((value) => value === error) && (
              <a href={routeHref(error === 'missingKey' ? 'settings' : 'costs')}>
                {t(error === 'missingKey' ? 'nav.settings' : 'nav.costs')}
              </a>
            )}
          </p>
        )}
        {task?.visible && task.status === 'running' && <TaskProgress task={task} compact />}
      </Card>
      {result && (
        <Card>
          <header className="vm-script__actions">
            <h2>{result.title}</h2>
            <Button onClick={() => void api.showItemInFolder(result.projectFile)}>
              {t('scriptPage.reveal')}
            </Button>
          </header>
          {result.scenes.map((scene, i) => (
            <article className="vm-script__fact" key={i}>
              <h3>{scene.title}</h3>
              <p>{scene.narration}</p>
              <p>{scene.onScreen}</p>
              <p>
                {t('scriptPage.sceneMeta', { seconds: scene.seconds, template: scene.template })}
              </p>
              {!!scene.issues.length && (
                <p role="alert">
                  {t('scriptPage.unsupported', { values: scene.issues.join(', ') })}
                </p>
              )}
              <div className="vm-script__assets">
                {scene.requests.map((request, j) => {
                  const match = scene.matches[j];
                  const image = match && thumbnails[match.id];
                  return (
                    <figure key={j}>
                      {image && (
                        <img src={`data:image/png;base64,${image}`} alt="" loading="lazy" />
                      )}
                      <figcaption>
                        <strong>{match?.name ?? t('scriptPage.missing')}</strong>
                        <span>{request.description}</span>
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </article>
          ))}
        </Card>
      )}
    </div>
  );
}
