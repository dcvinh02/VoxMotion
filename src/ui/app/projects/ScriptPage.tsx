import { Dialog } from '../../components/Dialog';
import { ConfirmDialog } from '../../feedback/ConfirmDialog';
import type { EditorState, ScriptProjectSummary } from '@core/project/scriptEditor';
import { VIDEO_FORMAT_IDS, type VideoFormat } from '@core/project/formats';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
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
import { ScriptEditor } from './ScriptEditor';
import { SceneAssetsBoard } from './SceneAssetsBoard';
import './ScriptPage.css';

const TimelineEditor = lazy(async () => ({
  default: (await import('./TimelineEditor')).TimelineEditor,
}));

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
      format: '9:16',
      complexity: 'standard',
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
  const [hubFilter, setHubFilter] = useState<'all' | 'mine' | 'demo'>('all');
  const [cloneSource, setCloneSource] = useState<ScriptBrief | null>(null);
  const [cloneFormat, setCloneFormat] = useState<VideoFormat>('16:9');
  const [deleteTarget, setDeleteTarget] = useState<ScriptProjectSummary | null>(null);
  const [assetThumbs, setAssetThumbs] = useState<Record<number, string>>({});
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
          setBrief({ ...input, format: next.format });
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
    restored.current = '';
    localStorage.setItem('flow-file', f);
    go(f ? Number(localStorage.getItem('flow-step:' + f) ?? 1) : 0, f);
  }

  useEffect(() => {
    void api.librarySearch({ review: 'approved', kinds: ['image', 'svg'], limit: 100 }).then(
      (r) => setImages(r.items),
      () => {},
    );
  }, [api]);

  useEffect(() => {
    if (!state || step !== 2) return;
    let active = true;
    const ids = new Set(
      state.scenes.flatMap(
        (scene) => scene.assets?.matches.flatMap((m) => (m ? [m.id] : [])) ?? [],
      ),
    );
    async function load() {
      for (const id of ids) {
        if (!active) break;
        const img = await api.libraryThumbnail(id).catch(() => '');
        if (active && img) setAssetThumbs((prev) => ({ ...prev, [id]: img }));
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [api, state, step]);

  const [projects, setProjects] = useState<ScriptProjectSummary[]>([]);
  const loadProjects = useCallback(() => {
    void api.scriptProjects().then(
      (value) => {
        if (value.ok) setProjects(value.data);
      },
      () => undefined,
    );
  }, [api]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects, file]);

  const [error, setError] = useState<AiError>();
  const [taskId, setTaskId] = useState<string>();
  const runTask = useRunTask();
  const task = useTask(taskId);
  const busy = task?.status === 'running';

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

  function mutateSceneAsset(
    sceneId: string,
    op: 'replace' | 'add' | 'remove',
    slot?: number,
    libraryId?: number,
  ) {
    if (!file || !state) return;
    const pending = runTask({
      title: text('flow.assets'),
      category: 'library',
      run: () =>
        api.scriptEdit(file, {
          action: 'sceneAsset',
          revision: state.revision,
          sceneId,
          op,
          slot,
          libraryId,
        }),
    });
    setTaskId(pending.id);
    void pending.result.then(
      (res) => {
        if (res.ok && res.data.kind === 'project') accept(res.data.project);
        else if (!res.ok) setError(res.error);
      },
      () => setError('storage'),
    );
  }

  function startClone(sourceBrief: ScriptBrief, currentFormat: VideoFormat) {
    const nextFmt = VIDEO_FORMAT_IDS.find((f) => f !== currentFormat) ?? '16:9';
    setCloneFormat(nextFmt);
    setCloneSource(sourceBrief);
  }

  function confirmClone() {
    if (!cloneSource) return;
    const cloned: ScriptBrief = { ...cloneSource, format: cloneFormat };
    setCloneSource(null);
    open('');
    change(cloned);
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

  const filteredProjects = projects.filter((p) =>
    hubFilter === 'all' ? true : hubFilter === 'demo' ? p.demo : !p.demo,
  );
  const formatLocked = Boolean(file && state);

  return (
    <div className="vm-page vm-script" data-testid="page-projects">
      <header className="vm-page__header vm-hub__header">
        <div>
          <h1 className="vm-page__title">{t('nav.projects')}</h1>
          <p className="vm-page__description">{t('hub.title')}</p>
        </div>
        <div className="vm-script__actions">
          {projects.length > 0 && (
            <label className="vm-hub__quick-select">
              {t('scriptEditor.open')}
              <select value={file} onChange={(e) => open(e.target.value)}>
                <option value="">{t('scriptPage.choose')}</option>
                {projects.map((project) => (
                  <option key={project.file} value={project.file}>
                    {project.title} · {project.format} ·{' '}
                    {new Date(project.date).toLocaleDateString(i18n.language)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {file && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => open('')}
                data-testid="hub-new-project"
              >
                {t('hub.newProject')}
              </Button>
              {ready && (
                <Button
                  size="sm"
                  data-testid="open-studio-header"
                  onClick={() => void api.openStudio(file)}
                >
                  {t('hub.openStudio')}
                </Button>
              )}
            </>
          )}
        </div>
      </header>

      {!file && projects.length > 0 && (
        <section className="vm-hub" data-testid="project-hub">
          <div className="vm-hub__toolbar">
            <div className="vm-hub__filters" role="tablist">
              {(['all', 'mine', 'demo'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={hubFilter === tab}
                  className={`vm-hub__filter${hubFilter === tab ? ' is-active' : ''}`}
                  onClick={() => setHubFilter(tab)}
                >
                  {t(
                    tab === 'all'
                      ? 'hub.filterAll'
                      : tab === 'mine'
                        ? 'hub.filterMine'
                        : 'hub.filterDemo',
                  )}
                </button>
              ))}
            </div>
          </div>
          <div className="vm-hub__grid">
            {filteredProjects.map((project) => (
              <article key={project.file} className="vm-project-card">
                <div className="vm-project-card__top">
                  <span className="vm-pill vm-pill--accent">{project.format}</span>
                  {project.demo && (
                    <span className="vm-pill vm-pill--subtle">{t('hub.demoBadge')}</span>
                  )}
                  {project.hasExport && (
                    <span className="vm-pill vm-pill--ok">{t('hub.exportedBadge')}</span>
                  )}
                </div>
                <h3 className="vm-project-card__title">{project.title}</h3>
                <p className="vm-project-card__meta">
                  {t('hub.scenesCount', { count: project.sceneCount })} ·{' '}
                  {t('hub.voicedCount', { ready: project.voiceCount, total: project.sceneCount })} ·{' '}
                  {new Date(project.date).toLocaleDateString(i18n.language)}
                </p>
                <div className="vm-project-card__actions">
                  <Button size="sm" onClick={() => open(project.file)}>
                    {t('hub.openProject')}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void api.openStudio(project.file)}
                  >
                    {t('hub.openStudio')}
                  </Button>
                  {!project.demo && (
                    <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(project)}>
                      {t('hub.deleteProject')}
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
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
            <span className="vm-flow-steps__num">{i + 1}</span>
            <span>{t(`flow.${stage}`)}</span>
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
          <div className="vm-script__step-footer">
            {step === 1 && state?.approved && !editing && (
              <Button onClick={() => go(auto ? 3 : 2)}>{t('flow.next')}</Button>
            )}
            {step === 3 && ready && (
              <Button data-testid="open-studio-voice" onClick={() => void api.openStudio(file)}>
                {t('studio.openWindow')}
              </Button>
            )}
          </div>
        </div>
      )}

      {step === 2 && state && (
        <Card className="vm-storyboard-card">
          <div className="vm-script__actions vm-storyboard-card__head">
            <div>
              <h2>{t('flow.assets')}</h2>
              <span className="vm-pill vm-pill--accent">
                {t('hub.formatLocked', { format: state.format })}
              </span>
            </div>
            <Button
              data-testid="flow-accept-assets"
              onClick={() => {
                localStorage.setItem(reviewKey, reviewRevision);
                go(3);
              }}
            >
              {t('flow.next')}
            </Button>
          </div>
          {!!state.brief?.attachments?.length && (
            <div className="vm-attachments-bar">
              {state.brief.attachments.map((a) => (
                <span key={a.id} className="vm-pill vm-pill--subtle">
                  {a.name}
                </span>
              ))}
            </div>
          )}
          {state.scenes.map((scene, index) => (
            <section key={scene.id} className="vm-storyboard-scene">
              <header className="vm-storyboard-scene__head">
                <strong>
                  {t('scriptEditor.scene', { number: index + 1 })} · {scene.title}
                </strong>
                <p className="vm-meta-note">{scene.narration}</p>
              </header>
              <SceneAssetsBoard
                api={api}
                scene={scene}
                thumbnails={assetThumbs}
                disabled={busy}
                onReplace={(slot, libraryId) =>
                  mutateSceneAsset(scene.id, 'replace', slot, libraryId)
                }
                onAdd={(libraryId) => mutateSceneAsset(scene.id, 'add', undefined, libraryId)}
                onRemove={(slot) => mutateSceneAsset(scene.id, 'remove', slot)}
              />
            </section>
          ))}
        </Card>
      )}

      {step === 4 && state && (
        <div className="vm-timeline-launchpad">
          <div className="vm-studio-banner">
            <div>
              <h2>{t('studio.title')}</h2>
              <p className="vm-meta-note">{t('hub.formatLocked', { format: state.format })}</p>
            </div>
            <Button data-testid="open-studio-btn" onClick={() => void api.openStudio(file)}>
              {t('studio.openWindow')}
            </Button>
          </div>
          <Card className="vm-studio-inline-card">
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
        </div>
      )}

      {step === 5 && (
        <Card className="vm-export-card">
          <h2>{t('flow.export')}</h2>
          {state && (
            <p className="vm-meta-note">
              {state.title} · {t('hub.formatLocked', { format: state.format })} ·{' '}
              {t('hub.scenesCount', { count: state.scenes.length })}
            </p>
          )}
          <div className="vm-script__actions">
            <Button data-testid="flow-export" disabled={busy || !ready} onClick={exportVideo}>
              {t('flow.export')}
            </Button>
            {file && (
              <Button variant="secondary" onClick={() => void api.openStudio(file)}>
                {t('studio.openWindow')}
              </Button>
            )}
          </div>
          {output && <Button onClick={() => void api.showItemInFolder(output)}>{output}</Button>}
          {exportError && <p role="alert">{exportError}</p>}
          {task?.visible && busy && <TaskProgress task={task} compact />}
        </Card>
      )}

      {step === 0 && (
        <Card className="vm-brief-card">
          <div className="vm-brief-card__head">
            <h2>{t('scriptPage.title')}</h2>
            {formatLocked && state?.brief && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                data-testid="clone-format-btn"
                onClick={() => startClone(state.brief!, state.format)}
              >
                {t('hub.cloneFormat')}
              </Button>
            )}
          </div>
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
              const editorial = scriptBrief.omit({ auto: true, complexity: true });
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
                      format: state.format,
                      auto: brief.auto,
                      complexity: brief.complexity,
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
              <label className="vm-brief-topic">
                {t('scriptPage.topic')}
                <input
                  required
                  maxLength={300}
                  data-testid="flow-topic"
                  value={brief.topic}
                  onChange={(e) => change({ ...brief, topic: e.target.value })}
                />
              </label>

              <div className="vm-brief-section">
                <div className="vm-brief-section__head">
                  <strong>{t('flow.format')}</strong>
                  {formatLocked && (
                    <span className="vm-meta-note">{t('hub.lockedFormatHint')}</span>
                  )}
                </div>
                <div className="vm-format-cards">
                  {VIDEO_FORMAT_IDS.map((f) => {
                    const active = (brief.format ?? '9:16') === f;
                    return (
                      <button
                        key={f}
                        type="button"
                        disabled={formatLocked}
                        className={`vm-format-card${active ? ' is-active' : ''}`}
                        aria-pressed={active}
                        onClick={() => change({ ...brief, format: f })}
                      >
                        <span
                          className={`vm-format-glyph vm-format-glyph--${f.replace(':', 'x')}`}
                        />
                        <strong>{f}</strong>
                        <span>{t(`hub.formatLabel.${f}`)}</span>
                      </button>
                    );
                  })}
                </div>
                <select
                  className="vm-sr-select"
                  aria-label={t('flow.format')}
                  data-testid="flow-format"
                  disabled={formatLocked}
                  value={brief.format ?? '9:16'}
                  onChange={(e) =>
                    change({ ...brief, format: e.target.value as ScriptBrief['format'] })
                  }
                >
                  {VIDEO_FORMAT_IDS.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </div>

              <div className="vm-brief-section">
                <strong>{t('flow.complexity')}</strong>
                <div className="vm-complexity-cards">
                  {SCENE_COMPLEXITY_IDS.map((level) => {
                    const active = (brief.complexity ?? 'standard') === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        className={`vm-complexity-card${active ? ' is-active' : ''}`}
                        aria-pressed={active}
                        onClick={() => change({ ...brief, complexity: level })}
                      >
                        <strong>{t(`flow.complexityLevel.${level}`)}</strong>
                      </button>
                    );
                  })}
                </div>
                <select
                  className="vm-sr-select"
                  aria-label={t('flow.complexity')}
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
              </div>

              <div className="vm-script__grid">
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
                <label className="vm-checkbox-inline">
                  <input
                    type="checkbox"
                    checked={!!brief.auto}
                    onChange={(e) => change({ ...brief, auto: e.target.checked })}
                  />
                  <span>{t('flow.auto')}</span>
                </label>
              </div>

              <details className="vm-brief-more">
                <summary>{t('flow.more')}</summary>
                <div className="vm-script__grid">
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
                </div>
              </details>

              <div className="vm-script__actions">
                <Button
                  type="button"
                  variant="secondary"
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
                  <span key={a.id} className="vm-pill vm-pill--subtle">
                    {a.name}{' '}
                    <button
                      type="button"
                      className="vm-pill__remove"
                      aria-label={t('scriptPage.remove')}
                      onClick={() =>
                        change({
                          ...brief,
                          attachments: brief.attachments?.filter((x) => x.id !== a.id),
                        })
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>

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
                    variant="ghost"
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
                  variant="secondary"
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

      {cloneSource && (
        <Dialog open onClose={() => setCloneSource(null)} title={t('hub.cloneTitle')}>
          <p className="vm-meta-note">{t('hub.cloneDescription')}</p>
          <div className="vm-format-cards">
            {VIDEO_FORMAT_IDS.map((f) => (
              <button
                key={f}
                type="button"
                className={`vm-format-card${cloneFormat === f ? ' is-active' : ''}`}
                aria-pressed={cloneFormat === f}
                onClick={() => setCloneFormat(f)}
              >
                <span className={`vm-format-glyph vm-format-glyph--${f.replace(':', 'x')}`} />
                <strong>{f}</strong>
                <span>{t(`hub.formatLabel.${f}`)}</span>
              </button>
            ))}
          </div>
          <div className="vm-script__actions">
            <Button onClick={confirmClone}>{t('hub.cloneAction')}</Button>
            <Button variant="secondary" onClick={() => setCloneSource(null)}>
              {t('common.close')}
            </Button>
          </div>
        </Dialog>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('hub.deleteTitle')}
        consequence={t('hub.deleteConfirm', { title: deleteTarget?.title ?? '' })}
        confirmLabel={t('hub.deleteProject')}
        reversible={false}
        tone="danger"
        onConfirm={() => {
          const item = deleteTarget;
          setDeleteTarget(null);
          if (!item) return;
          void api.scriptDelete(item.file).then(() => {
            if (file === item.file) open('');
            loadProjects();
          });
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
