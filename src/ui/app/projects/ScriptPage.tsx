import { AiAction } from '../ai/AiAction';
import { ProjectQaPanel } from './ProjectQaPanel';
import type { QaIssue } from '@core/project/qa';
import { ExportQueuePanel } from './ExportQueuePanel';
import { ProjectGrid } from './ProjectGrid';
import type { ProjectAction, ProjectCard } from '@core/project/workspace';
import type { BrandLibrary } from '@core/brand';
import { AssetThumbnail, SceneAssetPicker } from './SceneAssetPicker';
import type { SceneEdit } from '@core/project/scriptEditor';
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
import { scriptBrief, type ScriptBrief, type ScriptQuote } from '@core/project/scriptDraft';
import { DEFAULT_SCENE_SUGGESTIONS } from '@core/project/sceneTemplates';
import type { AiError } from '@core/ai';
import type { VoxMotionApi } from '../../../preload/api';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { cx } from '../../components/cx';
import { Icon, type IconName } from '../../components/Icon';
import { Input } from '../../components/Input';
import { SegmentedControl } from '../../components/SegmentedControl';
import { Select } from '../../components/Select';
import { Switch } from '../../components/Switch';
import { formatSlug, VIDEO_FORMATS, type VideoFormat } from '@core/project/formats';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';
import { routeHref } from '../routes';
import './ScriptPage.css';

const emptyFact = { title: '', content: '', source: '' };
const fields = ['topic', 'purpose', 'audience', 'tone'] as const;
const STAGE_ICONS: Record<string, IconName> = {
  input: 'sparkle',
  script: 'doc',
  assets: 'library',
  voice: 'mic',
  timeline: 'film',
  export: 'export',
};
const FORMAT_NAMES: Record<VideoFormat, 'vertical' | 'landscape' | 'square' | 'portrait'> = {
  '9:16': 'vertical',
  '16:9': 'landscape',
  '1:1': 'square',
  '4:5': 'portrait',
};

export function ScriptPage({ api, mock }: { api: VoxMotionApi; mock?: boolean }) {
  const { t, i18n } = useTranslation();
  const [socialEnabled, setSocialEnabled] = useState(false);
  const [brands, setBrands] = useState<BrandLibrary>();
  useEffect(() => {
    let active = true;
    void api.getBootstrap().then(
      ({ settings }) => {
        if (active) {
          setBrands(settings.brands);
          setSocialEnabled(!!settings.social?.enabled);
        }
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [api]);
  const [batchQuotes, setBatchQuotes] = useState<{ description: string; usd: number }[]>();
  const [pendingAssets, setPendingAssets] = useState<Record<string, boolean>>({});
  const [assetSlot, setAssetSlot] = useState<{
    scene: string;
    mode?: 'browse' | 'import' | 'art';
    slot: number;
    request: NonNullable<SceneEdit['assets']>['requests'][number];
  }>();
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
        if (
          next.hasTimelineDraft &&
          next.approved &&
          next.scenes.length &&
          next.scenes.every((scene) => scene.voiceReady)
        ) {
          setStep(4);
          localStorage.setItem('flow-step:' + file, '4');
        }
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
  const [qaBlocked, setQaBlocked] = useState(false);
  const [qaTarget, setQaTarget] = useState<{ issue: QaIssue; fix: boolean }>();
  const [exportError, setExportError] = useState('');
  function go(n: number, f = file) {
    setStep(n);
    localStorage.setItem('flow-step:' + f, String(n));
  }
  function open(f: string) {
    setFile(f);
    setQaTarget(undefined);
    setQaBlocked(false);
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
  const ready =
    !!state?.approved && state.scenes.length > 0 && state.scenes.every((s) => s.voiceReady);
  const reviewed = ready || auto || localStorage.getItem(reviewKey) === reviewRevision;
  const [cutDirty, setCutDirty] = useState(false);
  const stages = ['input', 'script', 'assets', 'voice', 'timeline', 'export'] as const;

  const [projects, setProjects] = useState<ProjectCard[]>([]);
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
  const lockedStep = (i: number) =>
    busy ||
    cutDirty ||
    (editing && i >= 2) ||
    (i >= 3 && !reviewed) ||
    (i > 0 && !file) ||
    (i >= 2 && !state?.approved) ||
    (i >= 4 && !ready);
  const format = (brief.format ?? '9:16') as VideoFormat;
  const updateFact = (i: number, key: 'title' | 'content' | 'source', value: string) =>
    change({
      ...brief,
      sources: brief.sources.map((f, index) => (index === i ? { ...f, [key]: value } : f)),
    });
  const attachImages = () => {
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
        const merged = new Map([...(brief.attachments ?? []), ...r.data].map((a) => [a.id, a]));
        if (merged.size > 40) {
          setError('invalid');
          return;
        }
        change({ ...brief, attachments: [...merged.values()] });
      },
      () => setError('storage'),
    );
  };
  const missingArtwork =
    state?.scenes.flatMap((scene) =>
      (scene.assets?.requests ?? [])
        .filter((request, slot) => request.kind === 'visual' && !scene.assets?.matches[slot])
        .map((request) => request.description),
    ) ?? [];
  function artworkBatch(quotes?: NonNullable<typeof batchQuotes>) {
    const op = runTask({
      title: text('sceneAssets.generateAll'),
      category: 'ai',
      run: async ({ signal }) => {
        const results = [];
        for (const row of quotes ??
          missingArtwork.map((description) => ({ description, usd: 0 }))) {
          signal.throwIfAborted();
          const result = await api.artwork({
            action: quotes ? 'draw' : 'quote',
            description: row.description,
            approvedUsd: quotes ? row.usd : undefined,
          });
          if (!result.ok) return result;
          results.push({ description: row.description, usd: result.data.usd });
        }
        return { ok: true as const, data: results };
      },
    });
    setTaskId(op.id);
    void op.result.then(
      (result) => {
        if (!result.ok) setError(result.error);
        else if (!quotes) setBatchQuotes(result.data);
      },
      () => setError('storage'),
    );
  }
  function setProjectBrand(brandId: ScriptBrief['brandId']) {
    if (!file) {
      change({ ...brief, brandId });
      return;
    }
    const op = runTask({
      title: text('nav.brand'),
      category: 'system',
      run: () => api.scriptEdit(file, { action: 'brand', brandId, revision: state?.revision }),
    });
    setTaskId(op.id);
    void op.result.then(
      (result) => {
        if (result.ok && result.data.kind === 'project') {
          change({ ...brief, brandId });
          accept(result.data.project);
        } else if (!result.ok) setError(result.error);
      },
      () => setError('storage'),
    );
  }
  const [gridPreference, setShowProjects] = useState<boolean>();
  const showProjects = gridPreference ?? (!file && projects.length > 0);
  function projectOperation(action: ProjectAction) {
    setError(undefined);
    const operation = runTask({
      title: text('nav.projects'),
      category: 'system',
      run: () => api.projectAction(action),
    });
    setTaskId(operation.id);
    void operation.result
      .then(async (result) => {
        if (!result.ok) {
          setError(result.error);
          return;
        }
        if (action.action === 'trash' && action.file === file) open('');
        if (action.action === 'import' && result.data) open(result.data);
        if (action.action === 'package' && result.data) void api.showItemInFolder(result.data);
        const rows = await api.scriptProjects();
        if (rows.ok) setProjects(rows.data);
      })
      .catch(() => setError('storage'));
  }
  const currentProject = projects.find((p) => p.file === file);

  return (
    <div className="vm-page vm-script" data-testid="page-projects">
      <header className="vm-script__head">
        <div className="vm-page__header">
          <h1 className="vm-page__title">{currentProject?.title || t('nav.projects')}</h1>
          <p className="vm-page__description">
            {file ? t('projectsPage.openedHelp') : t('projectsPage.description')}
          </p>
        </div>
        <div className="vm-script__head-actions">
          {projects.some((project) => project.area !== 'trash' && project.editable) ? (
            <Select
              className="vm-script__picker"
              label={t('scriptEditor.open')}
              value={file}
              onChange={(e) => open(e.target.value)}
            >
              <option value="">{t('scriptPage.choose')}</option>
              {projects
                .filter((project) => project.area !== 'trash' && project.editable)
                .map((project) => (
                  <option key={project.file} value={project.file}>
                    {project.title} · {new Date(project.date).toLocaleDateString(i18n.language)}
                  </option>
                ))}
            </Select>
          ) : null}
          {file ? (
            <Button
              variant="primary"
              icon={<Icon name="plus" size={16} />}
              onClick={() => open('')}
            >
              {t('projectsPage.newProject')}
            </Button>
          ) : null}
        </div>
      </header>

      {(projects.length > 0 || showProjects) && (
        <Button
          type="button"
          aria-expanded={showProjects}
          onClick={() => setShowProjects(!showProjects)}
        >
          {t('projectGrid.manage')}
        </Button>
      )}
      {showProjects && (
        <ProjectGrid
          projects={projects}
          disabled={busy || cutDirty || editing}
          onAction={projectOperation}
          onOpen={(card) => {
            if (card.editable) {
              open(card.file);
              setShowProjects(false);
            } else {
              void api.showItemInFolder(card.file);
            }
          }}
        />
      )}
      {!file && !showProjects && projects.length === 0 && (
        <Button type="button" onClick={() => projectOperation({ action: 'import' })}>
          {t('projectGrid.import')}
        </Button>
      )}
      {showProjects && task?.visible && busy && <TaskProgress task={task} compact />}
      {showProjects && error && <p role="alert">{t(`ai.errors.${error}`)}</p>}
      <nav className="vm-flow-steps" aria-label={t('flow.steps')}>
        <ol>
          {stages.map((stage, i) => {
            const locked = lockedStep(i);
            const done = i < step && !locked;
            return (
              <li
                key={stage}
                className={cx(
                  'vm-flow-step',
                  step === i && 'vm-flow-step--current',
                  done && 'vm-flow-step--done',
                )}
              >
                <button
                  type="button"
                  data-testid={'flow-step-' + i}
                  aria-current={step === i ? 'step' : undefined}
                  disabled={locked}
                  onClick={() => go(i)}
                >
                  <span className="vm-flow-step__badge">
                    {done ? (
                      <Icon name="check" size={14} />
                    ) : (
                      <Icon name={STAGE_ICONS[stage] ?? 'sparkle'} size={14} />
                    )}
                  </span>
                  <span className="vm-flow-step__text">
                    <span className="vm-flow-step__number vm-num">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="vm-flow-step__label">{t(`flow.${stage}`)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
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
            <div className="vm-script__next">
              <Button
                variant="primary"
                icon={<Icon name="arrowRight" size={16} />}
                onClick={() => go(auto ? 3 : 2)}
              >
                {t('flow.next')}
              </Button>
            </div>
          )}
        </div>
      )}

      {step === 2 && state && (
        <Card className="vm-script__panel">
          <div className="vm-script__panel-head">
            <div className="vm-aistudio__card-title">
              <Icon name="library" size={18} />
              <h2>{t('flow.assets')}</h2>
            </div>
            <p className="vm-aistudio__note">{t('projectsPage.assetsHelp')}</p>
          </div>
          {state.brief?.attachments?.length ? (
            <div className="vm-script__chips">
              {state.brief.attachments.map((a) => (
                <span key={a.id} className="vm-script__chip">
                  <Icon name="image" size={14} />
                  {a.name}
                </span>
              ))}
            </div>
          ) : null}
          <AiAction
            job="draw"
            disabled={busy || !missingArtwork.length}
            onClick={() => {
              setError(undefined);
              artworkBatch();
            }}
          >
            {t('sceneAssets.generateAll')}
          </AiAction>
          {task?.visible && busy && <TaskProgress task={task} compact />}
          {error && <p role="alert">{t(`ai.errors.${error}`)}</p>}
          {batchQuotes && (
            <Dialog
              open
              title={t('sceneAssets.generateAll')}
              onClose={() => setBatchQuotes(undefined)}
            >
              <Button
                onClick={() => {
                  artworkBatch(batchQuotes);
                  setBatchQuotes(undefined);
                }}
              >
                {t('artwork.draw')} ·{' '}
                {new Intl.NumberFormat(i18n.language, {
                  style: 'currency',
                  currency: 'USD',
                  maximumFractionDigits: 8,
                }).format(batchQuotes.reduce((sum, row) => sum + row.usd, 0))}
              </Button>
            </Dialog>
          )}
          <div className="vm-script__scenes">
            {state.scenes.map((scene, sceneIndex) => (
              <section key={scene.id} className="vm-script__scene">
                <header>
                  <span className="vm-script__scene-no vm-num">
                    {String(sceneIndex + 1).padStart(2, '0')}
                  </span>
                  <strong>{scene.title}</strong>
                </header>
                <ul>
                  {scene.assets?.requests.map((req, i) => {
                    const match = scene.assets?.matches[i];
                    return (
                      <li
                        key={i}
                        className={cx(
                          'vm-script__request',
                          !match && 'vm-script__request--missing',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setAssetSlot({ scene: scene.id, slot: i, request: req })}
                        >
                          {match && <AssetThumbnail key={match.id} api={api} id={match.id} />}
                          {req.description}
                        </button>
                        <span className="vm-script__match">
                          <Icon name={match ? 'checkCircle' : 'alert'} size={14} />
                          <span>
                            {match?.name ??
                              (pendingAssets[file + ':' + scene.id + ':' + i]
                                ? t('sceneAssets.pending')
                                : t('scriptPage.missing'))}
                          </span>
                          {match && <span>{t('sceneAssets.assigned')}</span>}
                          {!match && (
                            <span className="vm-script__actions">
                              <Button
                                size="sm"
                                onClick={() =>
                                  setAssetSlot({ scene: scene.id, slot: i, request: req })
                                }
                              >
                                {t('sceneAssets.browse')}
                              </Button>
                              <Button
                                size="sm"
                                onClick={() =>
                                  setAssetSlot({
                                    scene: scene.id,
                                    slot: i,
                                    request: req,
                                    mode: 'import',
                                  })
                                }
                              >
                                {t('sceneAssets.import')}
                              </Button>
                              <AiAction
                                job={req.kind === 'visual' ? 'draw' : undefined}
                                size="sm"
                                disabled={req.kind !== 'visual'}
                                onClick={() =>
                                  setAssetSlot({
                                    scene: scene.id,
                                    slot: i,
                                    request: req,
                                    mode: 'art',
                                  })
                                }
                              >
                                {t('artwork.title')}
                              </AiAction>
                            </span>
                          )}
                          {match && req.kind !== 'visual' && (
                            <Button
                              size="sm"
                              onClick={() => {
                                void api
                                  .libraryPreview(match.id)
                                  .then((base64) => {
                                    const bytes = Uint8Array.from(atob(base64), (char) =>
                                      char.charCodeAt(0),
                                    );
                                    const url = URL.createObjectURL(
                                      new Blob([bytes], { type: 'audio/wav' }),
                                    );
                                    const audio = new Audio(url);
                                    audio.addEventListener(
                                      'ended',
                                      () => URL.revokeObjectURL(url),
                                      { once: true },
                                    );
                                    return audio.play().catch((error) => {
                                      URL.revokeObjectURL(url);
                                      throw error;
                                    });
                                  })
                                  .catch(() => setError('storage'));
                              }}
                            >
                              {t('cut.play')}
                            </Button>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          <div className="vm-script__next">
            <Button
              variant="primary"
              icon={<Icon name="arrowRight" size={16} />}
              data-testid="flow-accept-assets"
              onClick={() => {
                localStorage.setItem(reviewKey, reviewRevision);
                go(3);
              }}
            >
              {t('flow.next')}
            </Button>
          </div>
        </Card>
      )}

      {assetSlot && step === 2 && (
        <SceneAssetPicker
          api={api}
          request={assetSlot.request}
          initialMode={assetSlot.mode}
          projectStyle={state?.style}
          usedIds={
            state?.scenes.flatMap(
              (scene) => scene.assets?.matches.flatMap((match) => (match ? [match.id] : [])) ?? [],
            ) ?? []
          }
          onPending={(pending) =>
            setPendingAssets((old) => ({
              ...old,
              [file + ':' + assetSlot.scene + ':' + assetSlot.slot]: pending,
            }))
          }
          onClose={() => setAssetSlot(undefined)}
          onPick={async (id) => {
            try {
              const result = await api.scriptEdit(file, {
                action: 'sceneAsset',
                scene: assetSlot.scene,
                slot: assetSlot.slot,
                id,
                revision: state?.revision,
              });
              if (!result.ok || result.data.kind !== 'project') return false;
              accept(result.data.project);
              setAssetSlot(undefined);
              return true;
            } catch {
              return false;
            }
          }}
        />
      )}
      {step === 4 && state && (
        <Card className="vm-script__panel">
          <Suspense fallback={<p>{t('flow.timeline')}</p>}>
            <TimelineEditor
              key={file}
              file={file}
              api={api}
              qaTarget={qaTarget}
              onDirty={setCutDirty}
              onSave={() => {
                setOutput('');
                void api.scriptEdit(file, { action: 'open' }).then((r) => {
                  if (r.ok && r.data.kind === 'project') accept(r.data.project);
                });
              }}
              next={() => {
                setQaTarget(undefined);
                go(5);
              }}
            />
          </Suspense>
        </Card>
      )}

      {step === 5 && file && state && (
        <ProjectQaPanel
          key={file}
          file={file}
          fps={state.fps ?? 30}
          api={api}
          onBlock={setQaBlocked}
          onIssue={(issue, fix) => {
            setQaTarget({ issue, fix });
            go(4);
          }}
        />
      )}
      {step === 5 && (
        <ExportQueuePanel
          api={api}
          file={file}
          title={currentProject?.title ?? brief.topic}
          disabled={!ready || busy || cutDirty || qaBlocked}
        />
      )}
      {step === 5 && (
        <Card className="vm-script__panel vm-script__export">
          <div className="vm-script__export-art" aria-hidden="true">
            <span
              className="vm-script__export-frame"
              style={{
                aspectRatio: `${VIDEO_FORMATS[format].width} / ${VIDEO_FORMATS[format].height}`,
              }}
            >
              <Icon name="play" size={28} fill="currentColor" />
            </span>
          </div>
          <div className="vm-script__export-body">
            <h2>{t('flow.export')}</h2>
            <p className="vm-aistudio__note">{t('projectsPage.exportHelp', { format })}</p>
            <div className="vm-script__actions">
              <Button
                variant="primary"
                size="lg"
                icon={<Icon name="export" size={18} />}
                data-testid="flow-export"
                disabled={busy || !ready || qaBlocked}
                onClick={exportVideo}
              >
                {t('flow.export')}
              </Button>
            </div>
            {task?.visible && busy && <TaskProgress task={task} compact />}
            {socialEnabled && state?.posts?.length ? (
              <a href={routeHref('posts')}>{t('nav.posts')}</a>
            ) : null}
            {output && (
              <div className="vm-script__output">
                <span className="vm-script__output-label">
                  <Icon name="checkCircle" size={16} />
                  {t('projectsPage.exported')}
                </span>
                <Button
                  variant="secondary"
                  icon={<Icon name="folder" size={16} />}
                  onClick={() => void api.showItemInFolder(output)}
                >
                  {output}
                </Button>
              </div>
            )}
            {exportError && (
              <div className="vm-ai-banner vm-ai-banner--error" role="alert">
                <Icon name="alertOctagon" size={18} />
                <span>{exportError}</span>
              </div>
            )}
          </div>
        </Card>
      )}

      {step === 0 && (
        <form
          className="vm-script__brief"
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
            const editorial = scriptBrief.omit({ auto: true, format: true, brandId: true });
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
                    brandId: brief.brandId,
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
            <div className="vm-script__columns">
              <Card className="vm-script__idea">
                <div className="vm-aistudio__card-title">
                  <Icon name="sparkle" size={18} />
                  <h2>{t('projectsPage.ideaTitle')}</h2>
                </div>
                <Input
                  className="vm-script__topic"
                  label={t('scriptPage.topic')}
                  placeholder={t('projectsPage.topicPlaceholder')}
                  required
                  maxLength={300}
                  data-testid="flow-topic"
                  value={brief.topic}
                  onChange={(e) => change({ ...brief, topic: e.target.value })}
                />

                <div className="vm-field">
                  <span className="vm-field__label" id="flow-format-label">
                    {t('flow.format')}
                  </span>
                  <div
                    className="vm-formats-pick"
                    role="radiogroup"
                    aria-labelledby="flow-format-label"
                    data-testid="flow-format"
                  >
                    {VIDEO_FORMAT_IDS.map((id) => {
                      const size = VIDEO_FORMATS[id];
                      return (
                        <button
                          key={id}
                          type="button"
                          role="radio"
                          aria-checked={format === id}
                          data-testid={`flow-format-${formatSlug(id)}`}
                          className="vm-formats-pick__item"
                          onClick={() => change({ ...brief, format: id })}
                        >
                          <span
                            className="vm-formats-pick__shape"
                            style={{ aspectRatio: `${size.width} / ${size.height}` }}
                          />
                          <span className="vm-formats-pick__name">
                            {t(`home.formats.${FORMAT_NAMES[id]}`)}
                          </span>
                          <span className="vm-formats-pick__ratio vm-num">{id}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Input
                  label={t('scriptPage.seconds')}
                  type="number"
                  min={6}
                  max={7200}
                  required
                  value={brief.seconds || ''}
                  onChange={(event) => change({ ...brief, seconds: Number(event.target.value) })}
                />

                <Select
                  label={t('nav.brand')}
                  value={brief.brandId ?? ''}
                  onChange={(event) => setProjectBrand(event.target.value || undefined)}
                >
                  <option value="">{t('brand.useDefault')}</option>
                  <option value="none">{t('brand.none')}</option>
                  {brands?.profiles.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </Select>
                <Switch
                  label={t('flow.auto')}
                  description={t('projectsPage.autoHelp')}
                  checked={!!brief.auto}
                  onChange={(value) => change({ ...brief, auto: value })}
                  data-testid="flow-auto"
                />

                <details className="vm-script__more">
                  <summary>
                    <Icon name="chevronDown" size={16} />
                    {t('flow.more')}
                  </summary>
                  <div className="vm-script__more-body">
                    {fields.slice(1).map((f) => (
                      <Input
                        key={f}
                        label={t(`scriptPage.${f}`)}
                        required
                        value={brief[f]}
                        onChange={(e) => change({ ...brief, [f]: e.target.value })}
                      />
                    ))}
                    <div className="vm-field">
                      <span className="vm-field__label">{t('scriptPage.language')}</span>
                      <SegmentedControl
                        label={t('scriptPage.language')}
                        size="sm"
                        value={brief.language}
                        onChange={(value) => change({ ...brief, language: value })}
                        options={[
                          { id: 'vi', label: t('scriptPage.vi') },
                          { id: 'en', label: t('scriptPage.en') },
                        ]}
                      />
                    </div>
                    <Select
                      label={t('scriptPage.suggestion')}
                      value={brief.field ?? ''}
                      onChange={(e) => change({ ...brief, field: e.target.value || undefined })}
                    >
                      <option value="">{t('scriptPage.choose')}</option>
                      {DEFAULT_SCENE_SUGGESTIONS.map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.label[lang]}
                        </option>
                      ))}
                    </Select>
                    {images.length > 0 ? (
                      <div className="vm-field vm-script__wide">
                        <span className="vm-field__label">{t('flow.images')}</span>
                        <div
                          className="vm-script__chips"
                          role="group"
                          aria-label={t('flow.images')}
                        >
                          {images.map((a) => {
                            const selected = (brief.imageIds ?? []).includes(a.id);
                            return (
                              <button
                                key={a.id}
                                type="button"
                                className="vm-chip-toggle"
                                aria-pressed={selected}
                                onClick={() =>
                                  change({
                                    ...brief,
                                    imageIds: selected
                                      ? (brief.imageIds ?? []).filter((id) => id !== a.id)
                                      : [...(brief.imageIds ?? []), a.id],
                                  })
                                }
                              >
                                {a.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </details>
              </Card>

              <Card className="vm-script__sources">
                <div className="vm-script__panel-head vm-script__panel-head--row">
                  <div className="vm-aistudio__card-title">
                    <Icon name="doc" size={18} />
                    <h2>{t('scriptPage.facts')}</h2>
                    <span className="vm-aistudio__count vm-num">{brief.sources.length}/12</span>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Icon name="plus" size={16} />}
                    disabled={brief.sources.length >= 12}
                    onClick={() => change({ ...brief, sources: [...brief.sources, emptyFact] })}
                  >
                    {t('scriptPage.add')}
                  </Button>
                </div>
                <p className="vm-aistudio__note">{t('projectsPage.factsHelp')}</p>
                {brief.sources.length === 0 ? (
                  <div className="vm-costs__empty">
                    <Icon name="doc" size={28} />
                    <p>{t('projectsPage.noFacts')}</p>
                  </div>
                ) : null}
                {brief.sources.map((fact, i) => (
                  <fieldset key={i} className="vm-script__fact">
                    <div className="vm-script__fact-head">
                      <span className="vm-script__scene-no vm-num">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        icon={<Icon name="trash" size={16} />}
                        onClick={() =>
                          change({
                            ...brief,
                            sources: brief.sources.filter((_, index) => i !== index),
                          })
                        }
                      >
                        {t('scriptPage.remove')}
                      </Button>
                    </div>
                    <Input
                      label={t('scriptPage.fact.title')}
                      required
                      maxLength={300}
                      value={fact.title}
                      onChange={(e) => updateFact(i, 'title', e.target.value)}
                    />
                    <div className="vm-field">
                      <label className="vm-field__label" htmlFor={`fact-content-${i}`}>
                        {t('scriptPage.fact.content')}
                      </label>
                      <textarea
                        id={`fact-content-${i}`}
                        className="vm-input vm-textarea"
                        required
                        maxLength={1600}
                        rows={3}
                        value={fact.content}
                        onChange={(e) => updateFact(i, 'content', e.target.value)}
                      />
                    </div>
                    <Input
                      label={t('scriptPage.fact.source')}
                      maxLength={500}
                      value={fact.source}
                      onChange={(e) => updateFact(i, 'source', e.target.value)}
                    />
                  </fieldset>
                ))}

                <div className="vm-script__attach">
                  <div>
                    <strong>{t('flow.attach')}</strong>
                    <p className="vm-aistudio__note">{t('projectsPage.attachHelp')}</p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    icon={<Icon name="upload" size={16} />}
                    onClick={attachImages}
                  >
                    {t('flow.attach')}
                  </Button>
                </div>
                {brief.attachments?.length ? (
                  <div className="vm-script__chips">
                    {brief.attachments.map((a) => (
                      <span key={a.id} className="vm-script__chip">
                        <Icon name="image" size={14} />
                        {a.name}
                        <button
                          type="button"
                          className="vm-script__chip-remove"
                          aria-label={t('projectsPage.removeImage', { name: a.name })}
                          onClick={() =>
                            change({
                              ...brief,
                              attachments: brief.attachments?.filter((x) => x.id !== a.id),
                            })
                          }
                        >
                          <Icon name="close" size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}
              </Card>
            </div>

            <div className="vm-script__bar">
              <p className="vm-script__summary">
                <Icon name="film" size={16} />
                {t('projectsPage.summary', {
                  format: t(`home.formats.${FORMAT_NAMES[format]}`),
                  ratio: format,
                  seconds: brief.seconds,
                  facts: brief.sources.length,
                })}
                {brief.auto ? <span className="vm-script__auto">{t('flow.auto')}</span> : null}
              </p>
              <AiAction
                job={file ? undefined : 'script'}
                variant="primary"
                size="lg"
                data-testid="flow-estimate"
                type="submit"
                icon={<Icon name="coins" size={18} />}
              >
                {t('scriptPage.estimate')}
              </AiAction>
            </div>
          </fieldset>

          {error && (
            <div className="vm-ai-banner vm-ai-banner--error" role="alert">
              <Icon name="alertOctagon" size={18} />
              <span>{t(`ai.errors.${error}`)}</span>
              {(['missingKey', 'budget', 'price'] as const).some((value) => value === error) && (
                <a
                  className="vm-aistudio__help"
                  href={routeHref(error === 'missingKey' ? 'ai' : 'costs')}
                >
                  {t(error === 'missingKey' ? 'nav.ai' : 'nav.costs')}
                </a>
              )}
            </div>
          )}
          {task?.visible && task.status === 'running' && <TaskProgress task={task} compact />}
        </form>
      )}

      {quote && (
        <Dialog open onClose={() => setQuote(undefined)} title={t('flow.estimate')}>
          <div className="vm-quote">
            <p className="vm-quote__amount vm-num">
              {t('projectsPage.quoteUsd', { usd: quote.usd.toFixed(4) })}
            </p>
            <p className="vm-quote__local vm-num">
              {t('projectsPage.quoteVnd', { vnd: Math.ceil(quote.vnd).toLocaleString(lang) })}
            </p>
            <ul className="vm-quote__facts">
              <li>
                <Icon name="calendar" size={16} />
                {t('flow.time', { seconds: Math.max(5, brief.seconds) })}
              </li>
              <li>
                <Icon name="info" size={16} />
                {t('scriptPage.quoted', {
                  usd: quote.usd.toFixed(4),
                  vnd: Math.ceil(quote.vnd).toLocaleString(lang),
                })}
              </li>
            </ul>
            <AiAction
              job="script"
              variant="primary"
              size="lg"
              fullWidth
              data-testid="flow-generate"
              icon={<Icon name="wand" size={18} />}
              onClick={generate}
            >
              {t('scriptPage.generate')}
            </AiAction>
          </div>
        </Dialog>
      )}
    </div>
  );
}
