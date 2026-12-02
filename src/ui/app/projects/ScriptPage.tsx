import { Dialog } from '../../components/Dialog';
import { ConfirmDialog } from '../../feedback/ConfirmDialog';
import type { EditorState, ScriptProjectSummary } from '@core/project/scriptEditor';
import { VIDEO_FORMAT_IDS, type VideoFormat } from '@core/project/formats';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  MAX_SCRIPT_SECONDS,
  SCENE_COMPLEXITY_IDS,
  scriptBrief,
  type AssetRequest,
  type SceneComplexity,
  type ScriptBrief,
  type ScriptQuote,
} from '@core/project/scriptDraft';
import { DEFAULT_SCENE_SUGGESTIONS } from '@core/project/sceneTemplates';
import type { AiError } from '@core/ai';
import type { VoxMotionApi } from '../../../preload/api';
import { PaperScene } from '../../art/PaperScene';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { Icon, type IconName } from '../../components/Icon';
import { SegmentedControl } from '../../components/SegmentedControl';
import { Slider } from '../../components/Slider';
import { InfoTip, Tooltip } from '../../components/Tooltip';
import { useRunTask, useTask, useTaskManager } from '../../feedback/TaskContext';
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
const DURATION_PRESETS = [
  { id: 's30', seconds: 30 },
  { id: 'm1', seconds: 60 },
  { id: 'm3', seconds: 180 },
  { id: 'm5', seconds: 300 },
  { id: 'm10', seconds: 600 },
  { id: 'm15', seconds: 900 },
] as const;
const formatDuration = (v: number) =>
  v < 60 ? `${v}s` : `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
const thumbSrc = (raw: string) => (raw.startsWith('data:') ? raw : `data:image/png;base64,${raw}`);

const FORMAT_ASPECTS: Record<VideoFormat, { w: number; h: number }> = {
  '16:9': { w: 16, h: 9 },
  '9:16': { w: 9, h: 16 },
  '1:1': { w: 1, h: 1 },
  '4:5': { w: 4, h: 5 },
};

const STAGE_META: readonly {
  id: 'input' | 'script' | 'assets' | 'voice' | 'timeline' | 'export';
  icon: IconName;
}[] = [
  { id: 'input', icon: 'sparkle' },
  { id: 'script', icon: 'edit' },
  { id: 'assets', icon: 'image' },
  { id: 'voice', icon: 'mic' },
  { id: 'timeline', icon: 'film' },
  { id: 'export', icon: 'export' },
];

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
  const [creating, setCreating] = useState(() => {
    const requested = sessionStorage.getItem('flow-new') === '1';
    if (requested) sessionStorage.removeItem('flow-new');
    return requested;
  });
  const [step, setStep] = useState(() =>
    Math.max(0, Math.min(5, Number(localStorage.getItem('flow-step:' + file)) || 0)),
  );
  const [state, setState] = useState<EditorState>();
  const [output, setOutput] = useState('');
  const [hubFilter, setHubFilter] = useState<'all' | 'mine' | 'demo'>('all');
  const [hubSearch, setHubSearch] = useState('');
  const [cloneSource, setCloneSource] = useState<ScriptBrief | null>(null);
  const [cloneFormat, setCloneFormat] = useState<VideoFormat>('16:9');
  const [deleteTarget, setDeleteTarget] = useState<ScriptProjectSummary | null>(null);
  const [assetThumbs, setAssetThumbs] = useState<Record<number, string>>({});
  const [selectedAssetScene, setSelectedAssetScene] = useState('');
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
  const [imagesTotal, setImagesTotal] = useState(0);
  const [imagesMore, setImagesMore] = useState(false);
  const [imagesOffset, setImagesOffset] = useState(0);
  const [imageNames, setImageNames] = useState<Record<number, string>>({});
  const [imageMode, setImageMode] = useState<'auto' | 'manual'>(() =>
    (brief.imageIds?.length ?? 0) > 0 ? 'manual' : 'auto',
  );
  const [imageQuery, setImageQuery] = useState('');
  const [exportError, setExportError] = useState('');

  function go(n: number, f = file) {
    setStep(n);
    localStorage.setItem('flow-step:' + f, String(n));
  }

  function open(f: string, toHub = false) {
    setFile(f);
    setOutput('');
    setState(undefined);
    setSelectedAssetScene('');
    setCreating(!f && !toHub);
    restored.current = '';
    localStorage.setItem('flow-file', f);
    go(f ? Number(localStorage.getItem('flow-step:' + f) ?? 1) : 0, f);
  }

  // Live server-side library search across ALL approved visuals (paginating 100/batch smoothly).
  useEffect(() => {
    let active = true;
    async function loadAll() {
      const collected: { id: number; name: string }[] = [];
      let offset = 0;
      while (active && offset < 2000) {
        const r = await api
          .librarySearch({
            text: imageQuery.trim(),
            review: 'approved',
            kinds: ['image', 'svg', 'map'],
            limit: 100,
            offset,
          })
          .catch(() => null);
        if (!active || !r) break;
        collected.push(...r.items);
        setImages([...collected]);
        setImagesTotal(r.total ?? collected.length);
        setImagesMore(r.more && offset + r.items.length < 2000);
        setImageNames((prev) => {
          const next = { ...prev };
          for (const item of r.items) next[item.id] = item.name;
          return next;
        });
        if (!r.more || r.items.length === 0) break;
        offset += r.items.length;
      }
    }
    void loadAll();
    return () => {
      active = false;
    };
  }, [api, imageQuery, imagesOffset]);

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

  useEffect(() => {
    if (!file || state || step === 1 || step === 3) return;
    let active = true;
    void api
      .scriptEdit(file, { action: 'open' })
      .then((res) => {
        if (active && res.ok && res.data.kind === 'project') accept(res.data.project);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api, file, state, step, accept]);

  // Sleep/release cached library thumbnails when entering Timeline (Step 4) so memory stays focused on the NLE.
  useEffect(() => {
    if (step !== 4) return;
    thumbLoaded.current.clear();
    const id = requestAnimationFrame(() => setAssetThumbs({}));
    return () => cancelAnimationFrame(id);
  }, [step]);

  const showHub = !file && !creating && projects.length > 0;
  const showComposer = (!file && (creating || projects.length === 0)) || (!!file && step === 0);

  // Lazily load real library thumbnails for manual picker, Project Hub covers, and Step 2 storyboard.
  const thumbLoaded = useRef(new Set<number>());
  const neededThumbIds: number[] = [];
  if (showComposer && imageMode === 'manual') {
    for (const id of brief.imageIds ?? []) neededThumbIds.push(id);
    for (const img of images) neededThumbIds.push(img.id);
  }
  if (showHub) {
    for (const p of projects) {
      if (!p.thumbnail && p.coverAssetIds?.[0]) neededThumbIds.push(p.coverAssetIds[0]);
    }
  }
  if (file && step === 2 && state) {
    for (const scene of state.scenes) {
      for (const m of scene.assets?.matches ?? []) {
        if (m) neededThumbIds.push(m.id);
      }
    }
  }
  const thumbKey = [...new Set(neededThumbIds)].sort((a, b) => a - b).join(',');
  useEffect(() => {
    if (!thumbKey) return;
    let active = true;
    const missing = thumbKey
      .split(',')
      .map(Number)
      .filter((id) => id > 0 && !thumbLoaded.current.has(id));
    if (!missing.length) return;
    let cursor = 0;
    async function worker() {
      while (active && cursor < missing.length) {
        const id = missing[cursor++]!;
        const img = await api.libraryThumbnail(id).catch(() => '');
        if (active && img) {
          thumbLoaded.current.add(id);
          setAssetThumbs((prev) => ({ ...prev, [id]: img }));
        }
      }
    }
    void Promise.all([worker(), worker(), worker(), worker()]);
    return () => {
      active = false;
    };
  }, [api, thumbKey]);

  const [error, setError] = useState<AiError>();
  const [taskId, setTaskId] = useState<string>();
  const runTask = useRunTask();
  const manager = useTaskManager();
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
    op: 'replace' | 'add' | 'remove' | 'update',
    slot?: number,
    libraryId?: number,
    request?: AssetRequest,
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
          request,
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

  function optimizeDirector(sceneId?: string) {
    if (!file || !state) return;
    const pending = runTask({
      title: text('storyboard.director.optimizing'),
      category: 'ai',
      run: () =>
        api.scriptEdit(file, {
          action: 'directorOptimize',
          revision: state.revision,
          ...(sceneId ? { sceneId } : {}),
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
    open('', false);
    change(cloned);
  }

  const [editing, setEditing] = useState(false);
  const reviewKey = 'flow-assets:' + file;
  const reviewRevision = state?.revision ?? 'initial';
  const auto = !!state?.brief?.auto;
  const reviewed =
    auto ||
    Boolean(state?.scenes.some((s) => s.voiceReady)) ||
    localStorage.getItem(reviewKey) === reviewRevision;
  const ready =
    !!state?.approved && state.scenes.length > 0 && state.scenes.every((s) => s.voiceReady);
  const [cutDirty, setCutDirty] = useState(false);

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
      run: async (ctx) => {
        const cancel = () => void api.scriptCancel();
        ctx.signal.addEventListener('abort', cancel);
        try {
          return await api.scriptRun(brief, accepted.usd);
        } finally {
          ctx.signal.removeEventListener('abort', cancel);
        }
      },
    });
    setTaskId(operation.id);
    void operation.result.then(
      (value) => {
        if (value.ok) {
          open(value.data.projectFile);
          go(1, value.data.projectFile);
        } else if (value.error !== 'cancelled') setError(value.error);
      },
      () => undefined,
    );
  }

  function cancelGenerate() {
    if (taskId) manager.cancel(taskId);
    void api.scriptCancel();
  }

  const formatLocked = Boolean(file && state);

  const filteredProjects = projects.filter((p) => {
    const matchesTab = hubFilter === 'all' ? true : hubFilter === 'demo' ? p.demo : !p.demo;
    const matchesQuery =
      !hubSearch.trim() || p.title.toLowerCase().includes(hubSearch.trim().toLowerCase());
    return matchesTab && matchesQuery;
  });
  const totalAssetSlots = (state?.scenes ?? []).reduce(
    (sum, s) => sum + (s.assets?.requests.length ?? 0),
    0,
  );
  const matchedAssetSlots = (state?.scenes ?? []).reduce(
    (sum, s) => sum + (s.assets?.matches.filter(Boolean).length ?? 0),
    0,
  );
  const totalDirectorWarnings = (state?.scenes ?? []).reduce(
    (sum, s) => sum + (s.assets?.directorReport?.warnings.length ?? 0),
    0,
  );
  const highDirectorWarnings = (state?.scenes ?? []).reduce(
    (sum, s) =>
      sum +
      (s.assets?.directorReport?.warnings.filter(
        (w) => w.level === 'HIGH' || w.level === 'CRITICAL',
      ).length ?? 0),
    0,
  );
  const visibleAssetScenes =
    state && selectedAssetScene
      ? state.scenes.filter((s) => s.id === selectedAssetScene)
      : (state?.scenes ?? []);

  return (
    <div className="vm-page vm-script" data-testid="page-projects">
      {/* Slim Compact Single-Row Topbar */}
      <header className="vm-script-bar">
        <div className="vm-script-bar__left">
          {!showHub && projects.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              icon={<Icon name="undo" size={16} />}
              onClick={() => open('', true)}
              data-testid="hub-back"
            >
              {t('hub.backToHub')}
            </Button>
          )}
          <div className="vm-script-bar__heading">
            <h1 className="vm-script-bar__title">{t('nav.projects')}</h1>
            {file && state && (
              <>
                <span className="vm-script-bar__sep" aria-hidden="true">
                  /
                </span>
                <span className="vm-script-bar__project">{state.title}</span>
                <span className="vm-pill vm-pill--accent vm-mono">{state.format}</span>
              </>
            )}
            {showHub && (
              <span className="vm-pill vm-pill--subtle">
                {t('hub.projectCount', { count: projects.length })}
              </span>
            )}
          </div>
        </div>

        <div className="vm-script-bar__right">
          {projects.length > 0 && (
            <label className="vm-script-bar__switcher">
              {t('scriptEditor.open')}
              <select value={file} onChange={(e) => open(e.target.value, false)}>
                <option value="">{t('scriptPage.choose')}</option>
                {projects.map((project) => (
                  <option key={project.file} value={project.file}>
                    {project.title} · {project.format}
                  </option>
                ))}
              </select>
            </label>
          )}

          {showHub && (
            <Button
              size="sm"
              variant="primary"
              icon={<Icon name="plus" size={16} />}
              onClick={() => open('', false)}
              data-testid="hub-new-project"
            >
              {t('hub.newProject')}
            </Button>
          )}

          {file && state?.brief && (
            <Tooltip content={t('tooltips.projects.cloneFormat')} placement="bottom" align="end">
              <Button
                size="sm"
                variant="ghost"
                icon={<Icon name="copy" size={15} />}
                data-testid="clone-format-btn"
                onClick={() => startClone(state.brief!, state.format)}
              >
                {t('hub.cloneFormat')}
              </Button>
            </Tooltip>
          )}

          {file && ready && (
            <Button
              size="sm"
              variant="primary"
              icon={<Icon name="film" size={16} />}
              data-testid="open-studio-header"
              onClick={() => void api.openStudio(file)}
            >
              {t('hub.openStudio')}
            </Button>
          )}
        </div>
      </header>

      {/* VIEW 1: Clean Project Hub */}
      {showHub && (
        <section className="vm-hub vm-panel-in" data-testid="project-hub">
          <div className="vm-hub__controls">
            <SegmentedControl
              label={t('hub.title')}
              size="sm"
              value={hubFilter}
              onChange={setHubFilter}
              options={[
                { id: 'all', label: t('hub.filterAll') },
                { id: 'mine', label: t('hub.filterMine') },
                { id: 'demo', label: t('hub.filterDemo') },
              ]}
            />
            <div className="vm-hub__search">
              <Icon name="search" size={16} />
              <input
                type="search"
                aria-label={t('hub.searchProjects')}
                placeholder={t('hub.searchProjects')}
                value={hubSearch}
                onChange={(e) => setHubSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="vm-hub__grid">
            {filteredProjects.map((project, idx) => {
              const ratio = FORMAT_ASPECTS[project.format];
              const pct = project.sceneCount
                ? Math.round((project.voiceCount / project.sceneCount) * 100)
                : 0;
              const fallbackThumb = project.coverAssetIds
                ?.map((id) => assetThumbs[id])
                .find(Boolean);
              const coverSrc =
                project.thumbnail ?? (fallbackThumb ? thumbSrc(fallbackThumb) : undefined);
              const isExportThumb = Boolean(project.hasExport && project.thumbnail);
              return (
                <article
                  key={project.file}
                  className="vm-project-card"
                  style={{ '--i': idx } as CSSProperties}
                >
                  <div className="vm-project-card__preview" onClick={() => open(project.file)}>
                    <span
                      className={`vm-project-card__stage${coverSrc ? ' has-thumb' : ''}`}
                      style={{ aspectRatio: `${ratio.w} / ${ratio.h}` }}
                    >
                      {coverSrc ? (
                        <img
                          className={`vm-project-card__thumb${isExportThumb ? ' vm-project-card__thumb--export' : ' vm-project-card__thumb--asset'}`}
                          src={coverSrc}
                          alt={project.title}
                        />
                      ) : (
                        <PaperScene animated={false} aspect={ratio.w / ratio.h} focusX={440} />
                      )}
                    </span>
                    <div className="vm-project-card__badges">
                      <span className="vm-pill vm-pill--accent vm-mono">{project.format}</span>
                      {project.demo && (
                        <span className="vm-pill vm-pill--dark">{t('hub.demoBadge')}</span>
                      )}
                      {project.hasExport && (
                        <span className="vm-pill vm-pill--ok">{t('hub.exportedBadge')}</span>
                      )}
                    </div>
                  </div>
                  <div className="vm-project-card__body">
                    <h3 className="vm-project-card__title">{project.title}</h3>
                    <div className="vm-project-card__stats">
                      <span>{t('hub.scenesCount', { count: project.sceneCount })}</span>
                      <span>·</span>
                      <span>
                        {t('hub.voicedCount', {
                          ready: project.voiceCount,
                          total: project.sceneCount,
                        })}
                      </span>
                      <span>·</span>
                      <span>{new Date(project.date).toLocaleDateString(i18n.language)}</span>
                    </div>
                    <div className="vm-project-card__progress" aria-hidden="true">
                      <span style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div className="vm-project-card__actions">
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Icon name="edit" size={15} />}
                      onClick={() => open(project.file)}
                    >
                      {t('hub.openProject')}
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      icon={<Icon name="film" size={15} />}
                      onClick={() => void api.openStudio(project.file)}
                    >
                      {t('flow.timeline')}
                    </Button>
                    {!project.demo && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={t('hub.deleteProject')}
                        icon={<Icon name="trash" size={15} />}
                        onClick={() => setDeleteTarget(project)}
                      />
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {!filteredProjects.length && <p className="vm-meta-note">{t('hub.empty')}</p>}
        </section>
      )}

      {/* ACTIVE PROJECT STEPPER (Only shown when working inside a project!) */}
      {file && (
        <nav className="vm-flow-steps" aria-label={t('flow.steps')}>
          {STAGE_META.map((stage, i) => {
            const done =
              (i === 0 && Boolean(file)) ||
              (i === 1 && Boolean(state?.approved)) ||
              (i === 2 && reviewed && Boolean(state?.approved)) ||
              (i === 3 && ready) ||
              (i === 5 && Boolean(output));
            return (
              <button
                data-testid={'flow-step-' + i}
                key={stage.id}
                aria-current={step === i ? 'step' : undefined}
                data-done={done ? 'true' : undefined}
                disabled={
                  busy ||
                  cutDirty ||
                  (editing && i >= 2) ||
                  (i >= 3 && !reviewed) ||
                  (i >= 2 && !state?.approved) ||
                  (i >= 4 && !ready)
                }
                onClick={() => go(i)}
              >
                <span className="vm-flow-steps__badge">
                  {done && step !== i ? (
                    <Icon name="check" size={13} />
                  ) : (
                    <Icon name={stage.icon} size={13} />
                  )}
                </span>
                <span>{t(`flow.${stage.id}`)}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* ACTIVE PROJECT: Script (Step 1) & Voice (Step 3) — unmounted on Timeline so memory sleeps cleanly */}
      {file && (step === 1 || step === 3) && (
        <div className="vm-panel-in">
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
              <Button variant="primary" onClick={() => go(auto ? 3 : 2)}>
                {t('flow.next')}
              </Button>
            )}
            {step === 3 && ready && (
              <Button
                variant="primary"
                icon={<Icon name="film" size={16} />}
                data-testid="open-studio-voice"
                onClick={() => void api.openStudio(file)}
              >
                {t('studio.openWindow')}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* ACTIVE PROJECT: Full Visual Storyboard Assets (Step 2) */}
      {file && step === 2 && state && (
        <section className="vm-storyboard vm-panel-in" data-testid="assets-studio">
          <div className="vm-storyboard__bar">
            <div className="vm-storyboard__bar-info">
              <h2>{t('flow.assets')}</h2>
              <span
                className={`vm-pill ${matchedAssetSlots === totalAssetSlots ? 'vm-pill--ok' : 'vm-pill--accent'}`}
              >
                {t('scriptEditor.matchedAssetsSummary', {
                  matched: matchedAssetSlots,
                  total: totalAssetSlots,
                })}
              </span>
              <span className="vm-pill vm-pill--subtle">
                {t('hub.formatLocked', { format: state.format })}
              </span>
              {highDirectorWarnings > 0 ? (
                <span className="vm-pill vm-pill--danger" data-testid="director-warnings-summary">
                  {t('storyboard.director.highWarningsCount', { count: highDirectorWarnings })}
                </span>
              ) : totalDirectorWarnings > 0 ? (
                <span className="vm-pill vm-pill--accent" data-testid="director-warnings-summary">
                  {t('storyboard.director.warningsCount', { count: totalDirectorWarnings })}
                </span>
              ) : (
                <span className="vm-pill vm-pill--ok" data-testid="director-warnings-summary">
                  {t('storyboard.director.cleanBadge')}
                </span>
              )}
              {state.brief?.attachments?.map((a) => (
                <span key={a.id} className="vm-pill vm-pill--subtle">
                  {a.name}
                </span>
              ))}
            </div>
            <div className="vm-storyboard__bar-actions">
              <Tooltip
                content={t('tooltips.projects.directorOptimize')}
                placement="bottom"
                align="end"
              >
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Icon name="sparkle" size={15} />}
                  disabled={busy}
                  data-testid="director-optimize-all"
                  onClick={() => optimizeDirector()}
                >
                  {t('storyboard.director.optimizeAll')}
                </Button>
              </Tooltip>
              <Button
                variant="primary"
                data-testid="flow-accept-assets"
                onClick={() => {
                  localStorage.setItem(reviewKey, reviewRevision);
                  go(3);
                }}
              >
                {t('flow.next')}
              </Button>
            </div>
          </div>

          <div className="vm-assets-studio">
            <aside className="vm-assets-studio__rail">
              <div className="vm-script-rail-card">
                <div className="vm-script-rail-card__head">
                  <h3>{t('scriptEditor.outlineTitle')}</h3>
                  <span className="vm-pill vm-pill--subtle vm-mono">{state.scenes.length}</span>
                </div>
                <div className="vm-outline-list">
                  <button
                    type="button"
                    className={`vm-outline-item${!selectedAssetScene ? ' is-active' : ''}`}
                    onClick={() => setSelectedAssetScene('')}
                  >
                    <span className="vm-outline-item__num vm-mono">
                      <Icon name="layers" size={13} />
                    </span>
                    <span className="vm-outline-item__title">
                      {t('scriptEditor.allScenesFilter', { count: state.scenes.length })}
                    </span>
                  </button>
                  {state.scenes.map((scene, index) => {
                    const reqCount = scene.assets?.requests.length ?? 0;
                    const matchCount = scene.assets?.matches.filter(Boolean).length ?? 0;
                    const hasHighWarn = Boolean(
                      scene.assets?.directorReport?.warnings.some(
                        (w) => w.level === 'HIGH' || w.level === 'CRITICAL',
                      ),
                    );
                    const hasMissing = matchCount < reqCount || hasHighWarn;
                    return (
                      <button
                        key={scene.id}
                        type="button"
                        className={`vm-outline-item${selectedAssetScene === scene.id ? ' is-active' : ''}`}
                        onClick={() =>
                          setSelectedAssetScene((prev) => (prev === scene.id ? '' : scene.id))
                        }
                      >
                        <span className="vm-outline-item__num vm-mono">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="vm-outline-item__title">{scene.title}</span>
                        <span
                          className={`vm-outline-item__badge vm-mono${hasMissing ? ' is-warn' : ' is-ok'}`}
                        >
                          {matchCount}/{reqCount}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>

            <div className="vm-assets-studio__main">
              {visibleAssetScenes.map((scene) => {
                const index = state.scenes.findIndex((s) => s.id === scene.id);
                return (
                  <Card key={scene.id} className="vm-storyboard-scene">
                    <header className="vm-storyboard-scene__head">
                      <span className="vm-scene-num vm-mono">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="vm-storyboard-scene__copy">
                        <div className="vm-storyboard-scene__title-row">
                          <strong>{scene.title}</strong>
                          {scene.onScreen && (
                            <span className="vm-pill vm-pill--subtle">{scene.onScreen}</span>
                          )}
                        </div>
                        <p className="vm-storyboard-scene__quote">{scene.narration}</p>
                      </div>
                    </header>
                    <SceneAssetsBoard
                      api={api}
                      scene={scene}
                      thumbnails={assetThumbs}
                      disabled={busy}
                      onOptimize={() => optimizeDirector(scene.id)}
                      onReplace={(slot, libraryId) =>
                        mutateSceneAsset(scene.id, 'replace', slot, libraryId)
                      }
                      onAdd={(libraryId, request) =>
                        mutateSceneAsset(scene.id, 'add', undefined, libraryId, request)
                      }
                      onUpdate={(slot, request) =>
                        mutateSceneAsset(scene.id, 'update', slot, undefined, request)
                      }
                      onRemove={(slot) => mutateSceneAsset(scene.id, 'remove', slot)}
                    />
                  </Card>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ACTIVE PROJECT: Studio Launchpad & Inline Timeline (Step 4) */}
      {file && step === 4 && state && (
        <div className="vm-timeline-launchpad vm-panel-in">
          <div className="vm-studio-banner">
            <div className="vm-studio-banner__copy">
              <span className="vm-studio-banner__icon">
                <Icon name="film" size={20} />
              </span>
              <div>
                <h2>{t('studio.title')}</h2>
                <p className="vm-meta-note">{t('hub.formatLocked', { format: state.format })}</p>
              </div>
            </div>
            <Button
              variant="primary"
              icon={<Icon name="monitor" size={16} />}
              data-testid="open-studio-btn"
              onClick={() => void api.openStudio(file)}
            >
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

      {/* ACTIVE PROJECT: Export (Step 5) */}
      {file && step === 5 && (
        <Card className="vm-export-card vm-panel-in">
          <h2>{t('flow.export')}</h2>
          {state && (
            <p className="vm-meta-note">
              {state.title} · {t('hub.formatLocked', { format: state.format })} ·{' '}
              {t('hub.scenesCount', { count: state.scenes.length })}
            </p>
          )}
          <div className="vm-script__actions">
            <Button
              variant="primary"
              icon={<Icon name="export" size={16} />}
              data-testid="flow-export"
              disabled={busy || !ready}
              onClick={exportVideo}
            >
              {t('flow.export')}
            </Button>
            <Button
              variant="secondary"
              icon={<Icon name="film" size={16} />}
              onClick={() => void api.openStudio(file)}
            >
              {t('studio.openWindow')}
            </Button>
          </div>
          {output && (
            <Button variant="secondary" onClick={() => void api.showItemInFolder(output)}>
              {output}
            </Button>
          )}
          {exportError && <p role="alert">{exportError}</p>}
          {task?.visible && busy && <TaskProgress task={task} compact />}
        </Card>
      )}

      {/* VIEW 2 & Step 0: Focused 2-Column New Project Studio Composer */}
      {showComposer && (
        <form
          className="vm-composer vm-panel-in"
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
          <div className="vm-composer__grid">
            {/* Left Column: Editorial Content & Sources */}
            <Card className="vm-composer__main">
              <fieldset className="vm-composer__fieldset" disabled={busy}>
                <div className="vm-composer__section-head">
                  <Icon name="sparkle" size={18} />
                  <h2>{t('scriptPage.title')}</h2>
                </div>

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

                <div className="vm-duration-row">
                  <div className="vm-duration-row__slider">
                    <Slider
                      label={t('scriptPage.seconds')}
                      value={Math.max(6, Math.min(MAX_SCRIPT_SECONDS, brief.seconds || 18))}
                      min={6}
                      max={MAX_SCRIPT_SECONDS}
                      step={brief.seconds >= 120 ? 10 : 2}
                      onChange={(seconds) => change({ ...brief, seconds })}
                      formatValue={formatDuration}
                    />
                  </div>
                  <label className="vm-duration-row__input">
                    <span className="vm-sr-only">{t('scriptPage.seconds')}</span>
                    <input
                      required
                      type="number"
                      min="6"
                      max={MAX_SCRIPT_SECONDS}
                      value={brief.seconds || ''}
                      onChange={(e) => change({ ...brief, seconds: Number(e.target.value) })}
                    />
                  </label>
                </div>
                <div
                  className="vm-duration-presets"
                  role="group"
                  aria-label={t('scriptPage.seconds')}
                >
                  {DURATION_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`vm-chip${brief.seconds === preset.seconds ? ' is-active' : ''}`}
                      aria-pressed={brief.seconds === preset.seconds}
                      onClick={() => change({ ...brief, seconds: preset.seconds })}
                    >
                      {t(`flow.durationPreset.${preset.id}`)}
                    </button>
                  ))}
                </div>

                <div className="vm-script__actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={<Icon name="image" size={15} />}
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

                {/* Visual Library Images Picker: Let AI choose OR Pick visually with thumbnails */}
                <div className="vm-lib-picker" data-testid="composer-library-picker">
                  <div className="vm-lib-picker__head">
                    <strong>{t('flow.images')}</strong>
                    <SegmentedControl
                      label={t('flow.images')}
                      size="sm"
                      value={imageMode}
                      onChange={(mode) => {
                        setImageMode(mode);
                        if (mode === 'auto' && (brief.imageIds?.length ?? 0) > 0) {
                          change({ ...brief, imageIds: [] });
                        }
                      }}
                      options={[
                        { id: 'auto', label: t('flow.imageModeAuto') },
                        { id: 'manual', label: t('flow.imageModeManual') },
                      ]}
                    />
                  </div>
                  {imageMode === 'auto' ? (
                    <p className="vm-meta-note vm-lib-picker__hint">{t('flow.imageAutoHint')}</p>
                  ) : (
                    <div className="vm-lib-picker__body">
                      <div className="vm-lib-picker__toolbar">
                        <div className="vm-hub__search vm-lib-picker__search">
                          <Icon name="search" size={15} />
                          <input
                            type="search"
                            aria-label={t('flow.imageSearch')}
                            placeholder={t('flow.imageSearch')}
                            value={imageQuery}
                            onChange={(e) => {
                              setImageQuery(e.target.value);
                              setImagesOffset(0);
                            }}
                          />
                        </div>
                        <span className="vm-pill vm-pill--subtle">
                          {t('flow.imageCount', { shown: images.length, total: imagesTotal })}
                        </span>
                        {(brief.imageIds?.length ?? 0) > 0 && (
                          <div className="vm-lib-picker__selected-bar">
                            <span className="vm-pill vm-pill--accent">
                              {t('flow.imageSelected', { count: brief.imageIds!.length })}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => change({ ...brief, imageIds: [] })}
                            >
                              {t('flow.imageClear')}
                            </Button>
                          </div>
                        )}
                      </div>
                      {(brief.imageIds?.length ?? 0) > 0 && (
                        <div className="vm-lib-picker__chips">
                          {brief.imageIds!.map((id) => {
                            const label =
                              imageNames[id] ?? images.find((a) => a.id === id)?.name ?? `#${id}`;
                            return (
                              <span key={id} className="vm-lib-chip">
                                {assetThumbs[id] && <img src={thumbSrc(assetThumbs[id])} alt="" />}
                                <span>{label}</span>
                                <button
                                  type="button"
                                  className="vm-pill__remove"
                                  aria-label={t('scriptPage.remove')}
                                  onClick={() =>
                                    change({
                                      ...brief,
                                      imageIds: (brief.imageIds ?? []).filter((x) => x !== id),
                                    })
                                  }
                                >
                                  ×
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}
                      {images.length ? (
                        <>
                          <div className="vm-lib-picker__grid">
                            {images.map((item) => {
                              const selected = (brief.imageIds ?? []).includes(item.id);
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  className={`vm-lib-tile${selected ? ' is-selected' : ''}`}
                                  aria-pressed={selected}
                                  onClick={() => {
                                    const currentIds = brief.imageIds ?? [];
                                    const nextIds = selected
                                      ? currentIds.filter((x) => x !== item.id)
                                      : currentIds.length < 40
                                        ? [...currentIds, item.id]
                                        : currentIds;
                                    change({ ...brief, imageIds: nextIds });
                                  }}
                                >
                                  <span className="vm-lib-tile__thumb">
                                    {assetThumbs[item.id] ? (
                                      <img src={thumbSrc(assetThumbs[item.id]!)} alt={item.name} />
                                    ) : (
                                      <Icon name="image" size={20} />
                                    )}
                                    {selected && (
                                      <span className="vm-lib-tile__check" aria-hidden="true">
                                        <Icon name="check" size={12} />
                                      </span>
                                    )}
                                  </span>
                                  <span className="vm-lib-tile__name">{item.name}</span>
                                </button>
                              );
                            })}
                          </div>
                          {(imagesMore || images.length < imagesTotal) && (
                            <div className="vm-lib-picker__more">
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => setImagesOffset(images.length)}
                              >
                                {t('flow.imageLoadMore')}
                              </Button>
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="vm-meta-note">{t('flow.imageEmpty')}</p>
                      )}
                    </div>
                  )}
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
                  </div>
                </details>

                <div className="vm-facts-block">
                  <div className="vm-facts-block__head">
                    <h3>
                      {t('scriptPage.facts')}
                      <InfoTip
                        content={t('tooltips.projects.sources')}
                        label={t('scriptPage.facts')}
                        align="start"
                      />
                    </h3>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={<Icon name="plus" size={14} />}
                      disabled={brief.sources.length >= 12}
                      onClick={() => change({ ...brief, sources: [...brief.sources, emptyFact] })}
                    >
                      {t('scriptPage.add')}
                    </Button>
                  </div>
                  {brief.sources.map((fact, i) => (
                    <fieldset key={i} className="vm-script__fact">
                      {(['title', 'content', 'source'] as const).map((key) => (
                        <label key={key}>
                          {t(`scriptPage.fact.${key}`)}
                          {key === 'content' ? (
                            <textarea
                              required
                              maxLength={1600}
                              rows={2}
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
                          change({
                            ...brief,
                            sources: brief.sources.filter((_, index) => i !== index),
                          })
                        }
                      >
                        {t('scriptPage.remove')}
                      </Button>
                    </fieldset>
                  ))}
                </div>
              </fieldset>
            </Card>

            {/* Right Column: Sticky Visual Framing & Complexity Panel */}
            <Card className="vm-composer__side">
              <fieldset className="vm-composer__fieldset" disabled={busy}>
                <div className="vm-composer__section-head">
                  <Icon name="layers" size={18} />
                  <h2>{t('hub.setupPanel')}</h2>
                </div>

                <div className="vm-brief-section">
                  <div className="vm-brief-section__head">
                    <strong>
                      {t('flow.format')}
                      <InfoTip
                        content={t('tooltips.projects.format')}
                        label={t('flow.format')}
                        align="end"
                      />
                    </strong>
                    {formatLocked && (
                      <span className="vm-pill vm-pill--subtle">
                        {t('hub.formatLocked', { format: state!.format })}
                      </span>
                    )}
                  </div>
                  {formatLocked && <p className="vm-meta-note">{t('hub.lockedFormatHint')}</p>}
                  <div className="vm-format-cards">
                    {VIDEO_FORMAT_IDS.map((f) => {
                      const active = (brief.format ?? '9:16') === f;
                      const ratio = FORMAT_ASPECTS[f];
                      return (
                        <button
                          key={f}
                          type="button"
                          disabled={formatLocked}
                          className={`vm-format-card${active ? ' is-active' : ''}`}
                          aria-pressed={active}
                          onClick={() => change({ ...brief, format: f })}
                        >
                          <span className="vm-format-card__stage">
                            <span
                              className="vm-format-card__frame"
                              style={{ aspectRatio: `${ratio.w} / ${ratio.h}` }}
                            >
                              <PaperScene
                                animated={false}
                                aspect={ratio.w / ratio.h}
                                focusX={440}
                              />
                            </span>
                          </span>
                          <span className="vm-format-card__meta">
                            <strong className="vm-mono">{f}</strong>
                            <span>
                              {t(
                                `hub.formatLabel.${f.replace(':', 'x') as '16x9' | '9x16' | '1x1' | '4x5'}`,
                              )}
                            </span>
                          </span>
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
                  <strong>
                    {t('flow.complexity')}
                    <InfoTip
                      content={t('tooltips.projects.complexity')}
                      label={t('flow.complexity')}
                      align="end"
                    />
                  </strong>
                  <div className="vm-complexity-list">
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
                          <span className="vm-complexity-card__icon">
                            <Icon name="layers" size={16} />
                          </span>
                          <span className="vm-complexity-card__copy">
                            <strong>{t(`flow.complexityLevel.${level}`)}</strong>
                            <span>{t(`hub.complexityHint.${level}`)}</span>
                          </span>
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

                <label className="vm-toggle-row">
                  <input
                    type="checkbox"
                    checked={!!brief.auto}
                    onChange={(e) => change({ ...brief, auto: e.target.checked })}
                  />
                  <span className="vm-toggle-pill" aria-hidden="true" />
                  <span>
                    {t('flow.auto')}
                    <InfoTip
                      content={t('tooltips.projects.autoMode')}
                      label={t('flow.auto')}
                      align="end"
                    />
                  </span>
                </label>

                <Button
                  variant="primary"
                  size="lg"
                  icon={<Icon name="wand" size={18} />}
                  data-testid="flow-estimate"
                  type="submit"
                  className="vm-composer__submit"
                >
                  {t('scriptPage.estimate')}
                </Button>
              </fieldset>

              {error && (
                <p role="alert" className="vm-meta-warn">
                  {t(`ai.errors.${error}`)}{' '}
                  {(['missingKey', 'budget', 'price'] as const).some((v) => v === error) && (
                    <a href={routeHref(error === 'missingKey' ? 'ai' : 'costs')}>
                      {t(error === 'missingKey' ? 'nav.ai' : 'nav.costs')}
                    </a>
                  )}
                </p>
              )}
              {busy && (
                <div className="vm-composer__running">
                  {task?.visible && <TaskProgress task={task} compact />}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={<Icon name="close" size={15} />}
                    data-testid="flow-cancel-generate"
                    onClick={cancelGenerate}
                  >
                    {t('flow.cancelGenerate')}
                  </Button>
                </div>
              )}
            </Card>
          </div>

          {quote && (
            <Dialog open onClose={() => setQuote(undefined)} title={t('flow.estimate')}>
              <p>{t('flow.time', { seconds: Math.max(5, brief.seconds) })}</p>
              <p>
                {t('scriptPage.quoted', {
                  usd: quote.usd.toFixed(4),
                  vnd: Math.ceil(quote.vnd).toLocaleString(lang),
                })}
              </p>
              <Button variant="primary" data-testid="flow-generate" onClick={generate}>
                {t('scriptPage.generate')}
              </Button>
            </Dialog>
          )}
        </form>
      )}

      {/* Clone to Another Aspect Ratio Dialog */}
      {cloneSource && (
        <Dialog open onClose={() => setCloneSource(null)} title={t('hub.cloneTitle')}>
          <p className="vm-meta-note">{t('hub.cloneDescription')}</p>
          <div className="vm-format-cards">
            {VIDEO_FORMAT_IDS.map((f) => {
              const ratio = FORMAT_ASPECTS[f];
              return (
                <button
                  key={f}
                  type="button"
                  className={`vm-format-card${cloneFormat === f ? ' is-active' : ''}`}
                  aria-pressed={cloneFormat === f}
                  onClick={() => setCloneFormat(f)}
                >
                  <span className="vm-format-card__stage">
                    <span
                      className="vm-format-card__frame"
                      style={{ aspectRatio: `${ratio.w} / ${ratio.h}` }}
                    >
                      <PaperScene animated={false} aspect={ratio.w / ratio.h} focusX={440} />
                    </span>
                  </span>
                  <span className="vm-format-card__meta">
                    <strong className="vm-mono">{f}</strong>
                    <span>
                      {t(
                        `hub.formatLabel.${f.replace(':', 'x') as '16x9' | '9x16' | '1x1' | '4x5'}`,
                      )}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="vm-script__actions">
            <Button variant="primary" onClick={confirmClone}>
              {t('hub.cloneAction')}
            </Button>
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
            if (file === item.file) open('', true);
            loadProjects();
          });
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
