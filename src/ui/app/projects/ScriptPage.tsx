import { Dialog } from '../../components/Dialog';
import type { EditorState } from '@core/project/scriptEditor';
import { VIDEO_FORMAT_IDS } from '@core/project/formats';
import { lazy, Suspense } from 'react';
const TimelineEditor = lazy(async () => ({
  default: (await import('./TimelineEditor')).TimelineEditor,
}));
import { ScriptEditor } from './ScriptEditor';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SCENE_COMPLEXITY_IDS,
  scriptBrief,
  type SceneComplexity,
  type ScriptBrief,
  type ScriptQuote,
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

export function ScriptPage({ api, mock }: { api: VoxMotionApi; mock?: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('vi') ? 'vi' : 'en';
  const [brief, setBrief] = useState<ScriptBrief>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('flow-input') ?? 'null');
      if (saved && typeof saved.topic === 'string' && Array.isArray(saved.sources)) return saved;
    } catch {
      /* Incomplete draft storage is recoverable. */
    }
    return {
      topic: '',
      purpose: t('flow.purpose'),
      audience: t('flow.audience'),
      tone: t('flow.tone'),
      seconds: 18,
      language: lang,
      sources: [],
    };
  });
  const [quote, setQuote] = useState<ScriptQuote>();
  const [file, setFile] = useState(() => localStorage.getItem('flow-file') ?? '');
  const [step, setStep] = useState(() =>
    Math.max(0, Math.min(5, Number(localStorage.getItem('flow-step:' + file)) || 0)),
  );
  const [state, setState] = useState<EditorState>();
  const [output, setOutput] = useState('');
  const restored = useRef('');
  const accept = useCallback(
    (next: EditorState) => {
      setState(next);
      setOutput(next.output ?? '');
      if (restored.current !== file) {
        restored.current = file;
        if (next.brief) {
          let input = next.brief;
          try {
            const raw = localStorage.getItem('flow-input:' + file);
            if (raw) input = scriptBrief.parse(JSON.parse(raw));
          } catch {
            /* Use the saved project brief. */
          }
          setBrief(input);
        }
      }
    },
    [file],
  );
  const [images, setImages] = useState<{ id: number; name: string }[]>([]);
  const [exportError, setExportError] = useState('');
  function go(n: number, f = file) {
    setStep(n);
    localStorage.setItem('flow-step:' + f, String(n));
  }
  function open(f: string) {
    setFile(f);
    setOutput('');
    setState(undefined);
    localStorage.setItem('flow-file', f);
    go(f ? Number(localStorage.getItem('flow-step:' + f) ?? 1) : 0, f);
  }
  useEffect(() => {
    void api.librarySearch({ review: 'approved', kinds: ['image', 'svg'], limit: 100 }).then(
      (r) => setImages(r.items),
      () => {},
    );
  }, [api]);
  function exportVideo() {
    setExportError('');
    const op = runTask({
      title: text('flow.export'),
      category: 'render',
      run: async (ctx) => {
        const stop = api.onRenderProgress((p) => ctx.report({ progress: p.progress }));
        const cancel = () => void api.cancelRender();
        ctx.signal.addEventListener('abort', cancel);
        try {
          return await api.renderScript(file);
        } finally {
          stop();
          ctx.signal.removeEventListener('abort', cancel);
        }
      },
    });
    setTaskId(op.id);
    void op.result.then(
      (r) => (r.ok ? setOutput(r.value.output) : setExportError(t('flow.failed'))),
      () => setExportError(t('flow.failed')),
    );
  }
  const [editing, setEditing] = useState(false);
  const reviewKey = 'flow-assets:' + file;
  const reviewRevision = state?.revision ?? 'initial';
  const auto = !!state?.brief?.auto;
  const reviewed = auto || localStorage.getItem(reviewKey) === reviewRevision;
  const ready =
    !!state?.approved && state.scenes.length > 0 && state.scenes.every((s) => s.voiceReady);
  const [cutDirty, setCutDirty] = useState(false);
  const stages = ['input', 'script', 'assets', 'voice', 'timeline', 'export'] as const;

  const [projects, setProjects] = useState<{ file: string; title: string; date: string }[]>([]);
  useEffect(() => {
    let active = true;
    void api.scriptProjects().then(
      (value) => {
        if (active && value.ok) setProjects(value.data);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [api, file]);
  const [error, setError] = useState<AiError>();
  const [taskId, setTaskId] = useState<string>();
  const runTask = useRunTask();
  const task = useTask(taskId);
  const busy = task?.status === 'running';
  function change(next: ScriptBrief) {
    setBrief(next);
    localStorage.setItem('flow-input', JSON.stringify(next));
    if (file) localStorage.setItem('flow-input:' + file, JSON.stringify(next));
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
        if (value.ok) {
          open(value.data.projectFile);
          go(1, value.data.projectFile);
        } else setError(value.error);
      },
      () => undefined,
    );
  }
  return (
    <div className="vm-page vm-script" data-testid="page-projects">
      <header className="vm-page__header">
        <h1 className="vm-page__title">{t('nav.projects')}</h1>
      </header>
      {projects.length > 0 && (
        <label>
          {t('scriptEditor.open')}
          <select value={file} onChange={(e) => open(e.target.value)}>
            <option value="">{t('scriptPage.choose')}</option>
            {projects.map((project) => (
              <option key={project.file} value={project.file}>
                {project.title} · {new Date(project.date).toLocaleDateString(i18n.language)}
              </option>
            ))}
          </select>
        </label>
      )}
      {file && (
        <div className="vm-script__actions">
          <Button variant="secondary" onClick={() => open('')}>
            {t('scriptPage.title')}
          </Button>
        </div>
      )}
      <nav className="vm-flow-steps" aria-label={t('flow.steps')}>
        {stages.map((stage, i) => (
          <button
            data-testid={'flow-step-' + i}
            key={stage}
            aria-current={step === i ? 'step' : undefined}
            disabled={
              busy ||
              cutDirty ||
              (editing && i >= 2) ||
              (i >= 3 && !reviewed) ||
              (i > 0 && !file) ||
              (i >= 2 && !state?.approved) ||
              (i >= 4 && !ready)
            }
            onClick={() => go(i)}
          >
            {i + 1} · {t(`flow.${stage}`)}
          </button>
        ))}
      </nav>
      {file && (
        <div hidden={step !== 1 && step !== 3}>
          <ScriptEditor
            key={file}
            api={api}
            file={file}
            mock={mock}
            voiceStep={step === 3}
            onState={accept}
            onEditing={setEditing}
            auto={auto}
            onApproved={() => {
              if (auto) go(3);
            }}
            onVoiced={() => {
              if (auto) {
                go(5);
                exportVideo();
              } else go(4);
            }}
          />
          {step === 1 && state?.approved && !editing && (
            <Button onClick={() => go(auto ? 3 : 2)}>{t('flow.next')}</Button>
          )}
        </div>
      )}
      {step === 2 && state && (
        <Card>
          <h2>{t('flow.assets')}</h2>
          {state.brief?.attachments?.map((a) => (
            <p key={a.id}>{a.name}</p>
          ))}
          {state.scenes.map((scene) => (
            <section key={scene.id}>
              <strong>{scene.title}</strong>
              {scene.assets?.requests.map((req, i) => (
                <p key={i}>
                  {req.description} · {scene.assets?.matches[i]?.name ?? t('scriptPage.missing')}
                </p>
              ))}
            </section>
          ))}
          <Button
            data-testid="flow-accept-assets"
            onClick={() => {
              localStorage.setItem(reviewKey, reviewRevision);
              go(3);
            }}
          >
            {t('flow.next')}
          </Button>
        </Card>
      )}
      {step === 4 && state && (
        <Card>
          <Suspense fallback={<p>{t('flow.timeline')}</p>}>
            <TimelineEditor
              key={file}
              file={file}
              api={api}
              onDirty={setCutDirty}
              onSave={() => {
                setOutput('');
                void api.scriptEdit(file, { action: 'open' }).then((r) => {
                  if (r.ok && r.data.kind === 'project') accept(r.data.project);
                });
              }}
              next={() => go(5)}
            />
          </Suspense>
        </Card>
      )}
      {step === 5 && (
        <Card>
          <h2>{t('flow.export')}</h2>
          <Button data-testid="flow-export" disabled={busy || !ready} onClick={exportVideo}>
            {t('flow.export')}
          </Button>
          {output && <Button onClick={() => void api.showItemInFolder(output)}>{output}</Button>}
          {exportError && <p role="alert">{exportError}</p>}
          {task?.visible && busy && <TaskProgress task={task} compact />}
        </Card>
      )}
      {step === 0 && (
        <Card>
          <h2>{t('scriptPage.title')}</h2>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!scriptBrief.safeParse(brief).success) {
                setError('invalid');
                return;
              }
              if (
                file &&
                state?.brief &&
                JSON.stringify(scriptBrief.parse(state.brief)) ===
                  JSON.stringify(scriptBrief.parse(brief))
              ) {
                go(1);
                return;
              }
              const editorial = scriptBrief.omit({ auto: true, format: true });
              if (
                file &&
                state?.brief &&
                JSON.stringify(editorial.parse(state.brief)) ===
                  JSON.stringify(editorial.parse(brief))
              ) {
                const op = runTask({
                  title: text('flow.input'),
                  category: 'system',
                  run: () =>
                    api.scriptEdit(file, {
                      action: 'production',
                      revision: state.revision,
                      format: brief.format,
                      auto: brief.auto,
                    }),
                });
                setTaskId(op.id);
                void op.result.then(
                  (r) => {
                    if (r.ok && r.data.kind === 'project') {
                      accept(r.data.project);
                      go(1);
                    } else if (!r.ok) setError(r.error);
                  },
                  () => setError('storage'),
                );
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
                <label>
                  {t('scriptPage.topic')}
                  <input
                    required
                    maxLength={300}
                    data-testid="flow-topic"
                    value={brief.topic}
                    onChange={(e) => change({ ...brief, topic: e.target.value })}
                  />
                </label>
                <label>
                  {t('flow.format')}
                  <select
                    data-testid="flow-format"
                    value={brief.format ?? '9:16'}
                    onChange={(e) =>
                      change({ ...brief, format: e.target.value as ScriptBrief['format'] })
                    }
                  >
                    {VIDEO_FORMAT_IDS.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('flow.complexity')}
                  <select
                    data-testid="flow-complexity"
                    value={brief.complexity ?? 'standard'}
                    onChange={(e) =>
                      change({ ...brief, complexity: e.target.value as SceneComplexity })
                    }
                  >
                    {SCENE_COMPLEXITY_IDS.map((level) => (
                      <option key={level} value={level}>
                        {t(`flow.complexityLevel.${level}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={!!brief.auto}
                    onChange={(e) => change({ ...brief, auto: e.target.checked })}
                  />
                  {t('flow.auto')}
                </label>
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
                <details>
                  <summary>{t('flow.more')}</summary>
                  {fields.slice(1).map((f) => (
                    <label key={f}>
                      {t(`scriptPage.${f}`)}
                      <input
                        required
                        value={brief[f]}
                        onChange={(e) => change({ ...brief, [f]: e.target.value })}
                      />
                    </label>
                  ))}
                  <label>
                    {t('flow.images')}
                    <select
                      multiple
                      value={(brief.imageIds ?? []).map(String)}
                      onChange={(e) =>
                        change({
                          ...brief,
                          imageIds: Array.from(e.target.selectedOptions, (o) => Number(o.value)),
                        })
                      }
                    >
                      {images.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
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
                </details>
              </div>
              <Button
                type="button"
                onClick={() => {
                  const op = runTask({
                    title: text('flow.attach'),
                    category: 'library',
                    run: () => api.pickFlowImages(),
                  });
                  setTaskId(op.id);
                  void op.result.then(
                    (r) => {
                      if (!r.ok) {
                        setError(r.error);
                        return;
                      }
                      const merged = new Map(
                        [...(brief.attachments ?? []), ...r.data].map((a) => [a.id, a]),
                      );
                      if (merged.size > 40) {
                        setError('invalid');
                        return;
                      }
                      change({ ...brief, attachments: [...merged.values()] });
                    },
                    () => setError('storage'),
                  );
                }}
              >
                {t('flow.attach')}
              </Button>
              {brief.attachments?.map((a) => (
                <div key={a.id}>
                  {a.name}{' '}
                  <Button
                    type="button"
                    onClick={() =>
                      change({
                        ...brief,
                        attachments: brief.attachments?.filter((x) => x.id !== a.id),
                      })
                    }
                  >
                    {t('scriptPage.remove')}
                  </Button>
                </div>
              ))}
              <h3>{t('scriptPage.facts')}</h3>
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
                <Button data-testid="flow-estimate" type="submit">
                  {t('scriptPage.estimate')}
                </Button>
              </div>
            </fieldset>
          </form>
          {quote && (
            <Dialog open onClose={() => setQuote(undefined)} title={t('flow.estimate')}>
              <p>{t('flow.time', { seconds: Math.max(5, brief.seconds) })}</p>
              <p>
                {t('scriptPage.quoted', {
                  usd: quote.usd.toFixed(4),
                  vnd: Math.ceil(quote.vnd).toLocaleString(lang),
                })}
              </p>
              <Button data-testid="flow-generate" onClick={generate}>
                {t('scriptPage.generate')}
              </Button>
            </Dialog>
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
      )}
    </div>
  );
}
