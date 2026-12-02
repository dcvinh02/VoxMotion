import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AiError } from '@core/ai';
import {
  POST_PLATFORMS,
  POST_STYLES,
  formatPostForCopy,
  normalizeHashtag,
  type PlatformPost,
  type PostGenerateRequest,
  type PostPlatform,
  type PostProjectContext,
  type PostStyle,
  type PostsQuote,
  type SavedPosts,
} from '@core/posts';
import type { ScriptProjectSummary } from '@core/project/scriptEditor';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Dialog } from '../../components/Dialog';
import { Icon } from '../../components/Icon';
import { InfoTip, Tooltip } from '../../components/Tooltip';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';
import { routeHref } from '../routes';
import './PostsPage.css';

const TITLE_LIMITS: Record<PostPlatform, number> = {
  youtube: 100,
  tiktok: 80,
  facebook: 120,
};

function formatDurationBadge(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`;
}

function formatCharCounter(count: number, max?: number) {
  return max ? `${count}/${max}` : String(count);
}

function parseHashtagInput(raw: string): string[] {
  const tokens = raw
    .split(/[\s,]+/)
    .map(normalizeHashtag)
    .filter(Boolean);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tokens) {
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(tag);
    }
  }
  return out;
}

export function PostsPage({ api }: { api: VoxMotionApi }) {
  const { t, i18n } = useTranslation();
  const [projects, setProjects] = useState<ScriptProjectSummary[]>([]);
  const [search, setSearch] = useState('');
  const [selectedFile, setSelectedFile] = useState('');
  const [context, setContext] = useState<PostProjectContext | null>(null);
  const [showScriptPreview, setShowScriptPreview] = useState(false);

  const [selectedPlatforms, setSelectedPlatforms] = useState<PostPlatform[]>([...POST_PLATFORMS]);
  const [style, setStyle] = useState<PostStyle>('curious');
  const [language, setLanguage] = useState<'vi' | 'en'>(
    i18n.language.startsWith('vi') ? 'vi' : 'en',
  );
  const [extraNotes, setExtraNotes] = useState('');

  const [draft, setDraft] = useState<SavedPosts | null>(null);
  const [activePlatform, setActivePlatform] = useState<PostPlatform>('youtube');
  const [dirty, setDirty] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [quote, setQuote] = useState<{ request: PostGenerateRequest; quote: PostsQuote } | null>(
    null,
  );
  const [error, setError] = useState<AiError | ''>('');

  const [taskId, setTaskId] = useState<string>();
  const runTask = useRunTask();
  const task = useTask(taskId);
  const working = task?.status === 'running';

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadProjects = useCallback(() => {
    void api
      .scriptProjects()
      .then((res) => {
        if (!res.ok) return;
        setProjects(res.data);
        setSelectedFile((prev) =>
          prev && res.data.some((p) => p.file === prev) ? prev : (res.data[0]?.file ?? ''),
        );
      })
      .catch(() => undefined);
  }, [api]);

  useEffect(() => {
    loadProjects();
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [loadProjects]);

  useEffect(() => {
    if (!selectedFile) return;
    let active = true;
    void api
      .postsLoad(selectedFile)
      .then((res) => {
        if (!active) return;
        setError('');
        setQuote(null);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        const ctx = res.data;
        setContext(ctx);
        setLanguage(ctx.saved?.language ?? ctx.language);
        setStyle(ctx.saved?.style ?? 'curious');
        setExtraNotes(ctx.saved?.extraNotes ?? '');
        setDraft(ctx.saved);
        setDirty(false);
        const firstAvailable = POST_PLATFORMS.find((p) => Boolean(ctx.saved?.posts[p]));
        if (firstAvailable) setActivePlatform(firstAvailable);
      })
      .catch(() => {
        if (active) setError('storage');
      });
    return () => {
      active = false;
    };
  }, [api, selectedFile]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => p.title.toLowerCase().includes(q));
  }, [projects, search]);

  function togglePlatform(p: PostPlatform) {
    setSelectedPlatforms((prev) => {
      if (prev.includes(p)) return prev.length > 1 ? prev.filter((x) => x !== p) : prev;
      return [...prev, p];
    });
  }

  function requestQuote(platformsOverride?: PostPlatform[]) {
    if (!selectedFile) return;
    const platforms = platformsOverride ?? selectedPlatforms;
    if (!platforms.length) return;
    setError('');
    setQuote(null);
    const request: PostGenerateRequest = {
      projectFile: selectedFile,
      platforms,
      style,
      language,
      extraNotes: extraNotes.trim(),
    };
    const op = runTask({
      title: text('postsPage.quotingTask'),
      category: 'ai',
      run: () => api.postsQuote(request),
    });
    setTaskId(op.id);
    void op.result.then((res) => {
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setQuote({ request, quote: res.data });
    });
  }

  function confirmGenerate() {
    if (!quote) return;
    const { request, quote: q } = quote;
    setQuote(null);
    setError('');
    const op = runTask({
      title: text('postsPage.generatingTask'),
      category: 'ai',
      run: () => api.postsGenerate(request, q.usd),
    });
    setTaskId(op.id);
    void op.result.then((res) => {
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setDraft(res.data);
      setDirty(false);
      const nextActive = request.platforms.find((p) => Boolean(res.data.posts[p]));
      if (nextActive) setActivePlatform(nextActive);
    });
  }

  function updateActivePost(patch: Partial<PlatformPost>) {
    if (!draft) return;
    const current = draft.posts[activePlatform];
    if (!current) return;
    setDraft({
      ...draft,
      posts: {
        ...draft.posts,
        [activePlatform]: { ...current, ...patch },
      },
    });
    setDirty(true);
  }

  function saveDraft() {
    if (!draft || !selectedFile) return;
    setError('');
    const op = runTask({
      title: text('postsPage.savingTask'),
      category: 'system',
      run: () => api.postsSave(selectedFile, { ...draft, style, language, extraNotes }),
    });
    setTaskId(op.id);
    void op.result.then((res) => {
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setDraft(res.data);
      setDirty(false);
      setSavedNotice(true);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => setSavedNotice(false), 1800);
    });
  }

  function copyValue(key: string, value: string) {
    if (!value.trim()) return;
    void api.copyText(value).then(() => {
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedKey(''), 1600);
    });
  }

  const currentPost = draft?.posts[activePlatform];

  return (
    <section className="vm-posts-page" data-testid="page-posts">
      <header className="vm-posts-header">
        <div>
          <h1>{t('nav.posts')}</h1>
          <p className="vm-posts-subtitle">{t('postsPage.subtitle')}</p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          icon={<Icon name="refresh" size={14} />}
          disabled={working}
          onClick={loadProjects}
        >
          {t('postsPage.refreshProjects')}
        </Button>
      </header>

      {projects.length === 0 ? (
        <Card className="vm-posts-empty-state" data-testid="posts-no-projects">
          <span className="vm-posts-empty-state__icon">
            <Icon name="posts" size={26} />
          </span>
          <h2>{t('postsPage.emptyProjectsTitle')}</h2>
          <p>{t('postsPage.emptyProjectsDesc')}</p>
          <a className="vm-posts-empty-cta" href={routeHref('projects')}>
            <Icon name="film" size={15} />
            <span>{t('postsPage.goToProjects')}</span>
          </a>
        </Card>
      ) : (
        <div className="vm-posts-layout">
          {/* Left Rail: Project Selector */}
          <aside className="vm-posts-rail" aria-label={t('postsPage.selectProject')}>
            <Card className="vm-posts-rail-card">
              <div className="vm-posts-rail-card__head">
                <h2>{t('postsPage.selectProject')}</h2>
                <span className="vm-posts-count vm-mono">{projects.length}</span>
              </div>
              <div className="vm-posts-search">
                <Icon name="search" size={14} />
                <input
                  type="search"
                  aria-label={t('postsPage.searchProjects')}
                  placeholder={t('postsPage.searchProjects')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="vm-posts-project-list" data-testid="posts-project-list">
                {filteredProjects.map((proj) => {
                  const active = proj.file === selectedFile;
                  return (
                    <button
                      key={proj.file}
                      type="button"
                      data-testid={`posts-project-item`}
                      data-active={active}
                      className={`vm-posts-project-item${active ? ' is-active' : ''}`}
                      onClick={() => setSelectedFile(proj.file)}
                    >
                      <span className="vm-posts-project-thumb">
                        {proj.thumbnail ? (
                          <img src={proj.thumbnail} alt="" loading="lazy" />
                        ) : (
                          <Icon name="film" size={16} />
                        )}
                      </span>
                      <span className="vm-posts-project-copy">
                        <strong>{proj.title}</strong>
                        <span className="vm-posts-project-meta">
                          <span className="vm-mono">{proj.format}</span>
                          <span>·</span>
                          <span>{t('hub.scenesCount', { count: proj.sceneCount })}</span>
                        </span>
                      </span>
                    </button>
                  );
                })}
                {filteredProjects.length === 0 && (
                  <p className="vm-posts-rail-empty">{t('hub.empty')}</p>
                )}
              </div>
            </Card>
          </aside>

          {/* Right Workspace: Generator Controls + Multi-Platform Editor */}
          <div className="vm-posts-workspace">
            {context && (
              <Card className="vm-posts-config-card">
                <div className="vm-posts-project-banner">
                  <div>
                    <h2 data-testid="posts-selected-title">{context.title}</h2>
                    <div className="vm-posts-project-badges">
                      <span className="vm-posts-badge vm-mono">{context.format}</span>
                      <span className="vm-posts-badge">
                        {t('hub.scenesCount', { count: context.sceneCount })}
                      </span>
                      <span className="vm-posts-badge vm-mono">
                        {formatDurationBadge(context.estimatedSeconds)}
                      </span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Icon name={showScriptPreview ? 'chevronUp' : 'chevronDown'} size={14} />}
                    onClick={() => setShowScriptPreview((v) => !v)}
                  >
                    {t('postsPage.previewScript')}
                  </Button>
                </div>

                {showScriptPreview && (
                  <ol className="vm-posts-script-preview">
                    {context.sceneSnippets.map((sc, idx) => (
                      <li key={idx}>
                        <strong>{sc.title}</strong>
                        <p>{sc.narration}</p>
                      </li>
                    ))}
                  </ol>
                )}

                <div className="vm-posts-controls-grid">
                  <div className="vm-posts-field">
                    <span className="vm-posts-label">{t('postsPage.platformsLabel')}</span>
                    <div className="vm-posts-platform-toggles">
                      {POST_PLATFORMS.map((platform) => {
                        const checked = selectedPlatforms.includes(platform);
                        return (
                          <button
                            key={platform}
                            type="button"
                            aria-pressed={checked}
                            data-testid={`posts-toggle-${platform}`}
                            className={`vm-posts-platform-pill is-${platform}${checked ? ' is-selected' : ''}`}
                            onClick={() => togglePlatform(platform)}
                          >
                            {checked && <Icon name="check" size={13} />}
                            <span>{t(`postsPage.platforms.${platform}`)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="vm-posts-inline-fields">
                    <label className="vm-posts-field">
                      <span className="vm-posts-label">
                        {t('postsPage.styleLabel')}
                        <InfoTip
                          content={t('tooltips.posts.style')}
                          label={t('postsPage.styleLabel')}
                          align="start"
                        />
                      </span>
                      <select
                        value={style}
                        disabled={working}
                        data-testid="posts-style-select"
                        onChange={(e) => setStyle(e.target.value as PostStyle)}
                      >
                        {POST_STYLES.map((s) => (
                          <option key={s} value={s}>
                            {t(`postsPage.styles.${s}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="vm-posts-field">
                      <span className="vm-posts-label">{t('postsPage.languageLabel')}</span>
                      <select
                        value={language}
                        disabled={working}
                        data-testid="posts-lang-select"
                        onChange={(e) => setLanguage(e.target.value as 'vi' | 'en')}
                      >
                        <option value="vi">{t('scriptEditor.voiceStudio.langVi')}</option>
                        <option value="en">{t('scriptEditor.voiceStudio.langEn')}</option>
                      </select>
                    </label>
                  </div>

                  <label className="vm-posts-field">
                    <span className="vm-posts-label">
                      {t('postsPage.extraNotesLabel')}
                      <InfoTip
                        content={t('tooltips.posts.extraNotes')}
                        label={t('postsPage.extraNotesLabel')}
                        align="start"
                      />
                    </span>
                    <input
                      maxLength={600}
                      disabled={working}
                      placeholder={t('postsPage.extraNotesPlaceholder')}
                      value={extraNotes}
                      onChange={(e) => setExtraNotes(e.target.value)}
                    />
                  </label>
                </div>

                {error && (
                  <div className="vm-posts-alert" role="alert" data-testid="posts-error-alert">
                    <Icon name="alert" size={16} />
                    <div>
                      <strong>{t(`ai.errors.${error}`)}</strong>
                      <div className="vm-posts-alert-links">
                        {(['missingKey', 'auth', 'permission', 'route'] as const).some(
                          (e) => e === error,
                        ) && <a href={routeHref('ai')}>{t('nav.ai')}</a>}
                        {(['price', 'budget'] as const).some((e) => e === error) && (
                          <a href={routeHref('costs')}>{t('nav.costs')}</a>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {task?.visible && working && <TaskProgress task={task} compact />}

                <div className="vm-posts-cta-row">
                  <Button
                    variant="primary"
                    size="lg"
                    icon={<Icon name="sparkle" size={16} />}
                    disabled={working || !selectedPlatforms.length}
                    data-testid="posts-generate-btn"
                    onClick={() => requestQuote()}
                  >
                    {t(draft ? 'postsPage.regenerateSelected' : 'postsPage.generateSelected')}
                  </Button>
                </div>
              </Card>
            )}

            {/* Multi-Platform Results & Live Editor */}
            <Card className="vm-posts-result-card" data-testid="posts-result-card">
              <div className="vm-posts-tabs-bar">
                <div
                  className="vm-posts-tabs"
                  role="tablist"
                  aria-label={t('postsPage.platformsLabel')}
                >
                  {POST_PLATFORMS.map((platform) => {
                    const hasContent = Boolean(draft?.posts[platform]);
                    const active = activePlatform === platform;
                    return (
                      <button
                        key={platform}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-testid={`posts-tab-${platform}`}
                        className={`vm-posts-tab is-${platform}${active ? ' is-active' : ''}`}
                        onClick={() => setActivePlatform(platform)}
                      >
                        <span>{t(`postsPage.platforms.${platform}`)}</span>
                        {hasContent && <span className="vm-posts-tab-dot" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>

                {currentPost && (
                  <div className="vm-posts-result-actions">
                    <Tooltip content={t('tooltips.posts.copyAll')} placement="top">
                      <Button
                        size="sm"
                        variant="primary"
                        icon={<Icon name={copiedKey === 'all' ? 'check' : 'copy'} size={14} />}
                        data-testid="posts-copy-all"
                        onClick={() => copyValue('all', formatPostForCopy(currentPost))}
                      >
                        {t(copiedKey === 'all' ? 'postsPage.copied' : 'postsPage.copyAll')}
                      </Button>
                    </Tooltip>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Icon name="check" size={14} />}
                      disabled={!dirty || working}
                      data-testid="posts-save-btn"
                      onClick={saveDraft}
                    >
                      {t(savedNotice ? 'postsPage.saved' : 'postsPage.saveEdits')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Icon name="refresh" size={14} />}
                      disabled={working}
                      onClick={() => requestQuote([activePlatform])}
                    >
                      {t('postsPage.regenerateOne')}
                    </Button>
                  </div>
                )}
              </div>

              {currentPost ? (
                <div className="vm-posts-editor" data-testid={`posts-editor-${activePlatform}`}>
                  <div className="vm-posts-editor-field">
                    <div className="vm-posts-editor-field__head">
                      <label htmlFor="vm-post-title">{t('postsPage.fields.title')}</label>
                      <div className="vm-posts-editor-field__meta">
                        <span
                          className={`vm-mono${currentPost.title.length > TITLE_LIMITS[activePlatform] ? ' is-over' : ''}`}
                        >
                          {formatCharCounter(
                            currentPost.title.length,
                            TITLE_LIMITS[activePlatform],
                          )}
                        </span>
                        <button
                          type="button"
                          className="vm-posts-mini-copy"
                          onClick={() => copyValue('title', currentPost.title)}
                        >
                          <Icon name={copiedKey === 'title' ? 'check' : 'copy'} size={12} />
                          <span>
                            {t(copiedKey === 'title' ? 'postsPage.copied' : 'postsPage.copy')}
                          </span>
                        </button>
                      </div>
                    </div>
                    <input
                      id="vm-post-title"
                      data-testid="posts-field-title"
                      value={currentPost.title}
                      maxLength={240}
                      onChange={(e) => updateActivePost({ title: e.target.value })}
                    />
                  </div>

                  <div className="vm-posts-editor-field">
                    <div className="vm-posts-editor-field__head">
                      <label htmlFor="vm-post-body">{t('postsPage.fields.body')}</label>
                      <div className="vm-posts-editor-field__meta">
                        <span className="vm-mono">
                          {formatCharCounter(currentPost.body.length)}
                        </span>
                        <button
                          type="button"
                          className="vm-posts-mini-copy"
                          onClick={() => copyValue('body', currentPost.body)}
                        >
                          <Icon name={copiedKey === 'body' ? 'check' : 'copy'} size={12} />
                          <span>
                            {t(copiedKey === 'body' ? 'postsPage.copied' : 'postsPage.copy')}
                          </span>
                        </button>
                      </div>
                    </div>
                    <textarea
                      id="vm-post-body"
                      data-testid="posts-field-body"
                      rows={activePlatform === 'youtube' ? 9 : 6}
                      value={currentPost.body}
                      maxLength={5000}
                      onChange={(e) => updateActivePost({ body: e.target.value })}
                    />
                  </div>

                  <div className="vm-posts-editor-field">
                    <div className="vm-posts-editor-field__head">
                      <label htmlFor="vm-post-cta">{t('postsPage.fields.cta')}</label>
                      {currentPost.cta && (
                        <button
                          type="button"
                          className="vm-posts-mini-copy"
                          onClick={() => copyValue('cta', currentPost.cta ?? '')}
                        >
                          <Icon name={copiedKey === 'cta' ? 'check' : 'copy'} size={12} />
                          <span>
                            {t(copiedKey === 'cta' ? 'postsPage.copied' : 'postsPage.copy')}
                          </span>
                        </button>
                      )}
                    </div>
                    <input
                      id="vm-post-cta"
                      value={currentPost.cta ?? ''}
                      maxLength={300}
                      placeholder={t('postsPage.fields.ctaPlaceholder')}
                      onChange={(e) => updateActivePost({ cta: e.target.value })}
                    />
                  </div>

                  <div className="vm-posts-editor-field">
                    <div className="vm-posts-editor-field__head">
                      <label htmlFor="vm-post-hashtags">{t('postsPage.fields.hashtags')}</label>
                      <div className="vm-posts-editor-field__meta">
                        <span className="vm-mono">{currentPost.hashtags.length}</span>
                        <button
                          type="button"
                          className="vm-posts-mini-copy"
                          data-testid="posts-copy-hashtags"
                          onClick={() => copyValue('hashtags', currentPost.hashtags.join(' '))}
                        >
                          <Icon name={copiedKey === 'hashtags' ? 'check' : 'copy'} size={12} />
                          <span>
                            {t(copiedKey === 'hashtags' ? 'postsPage.copied' : 'postsPage.copy')}
                          </span>
                        </button>
                      </div>
                    </div>
                    <div className="vm-posts-hashtag-chips" data-testid="posts-hashtag-chips">
                      {currentPost.hashtags.map((tag) => (
                        <span key={tag} className="vm-posts-chip">
                          {tag}
                        </span>
                      ))}
                    </div>
                    <input
                      id="vm-post-hashtags"
                      data-testid="posts-field-hashtags"
                      value={currentPost.hashtags.join(' ')}
                      onChange={(e) =>
                        updateActivePost({ hashtags: parseHashtagInput(e.target.value) })
                      }
                    />
                  </div>

                  {activePlatform === 'youtube' && (
                    <div className="vm-posts-editor-field">
                      <div className="vm-posts-editor-field__head">
                        <label htmlFor="vm-post-keywords">{t('postsPage.fields.keywords')}</label>
                        {(currentPost.keywords?.length ?? 0) > 0 && (
                          <button
                            type="button"
                            className="vm-posts-mini-copy"
                            onClick={() =>
                              copyValue('keywords', (currentPost.keywords ?? []).join(', '))
                            }
                          >
                            <Icon name={copiedKey === 'keywords' ? 'check' : 'copy'} size={12} />
                            <span>
                              {t(copiedKey === 'keywords' ? 'postsPage.copied' : 'postsPage.copy')}
                            </span>
                          </button>
                        )}
                      </div>
                      <input
                        id="vm-post-keywords"
                        value={(currentPost.keywords ?? []).join(', ')}
                        placeholder={t('postsPage.fields.keywordsPlaceholder')}
                        onChange={(e) =>
                          updateActivePost({
                            keywords: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="vm-posts-platform-empty">
                  <Icon name="sparkle" size={24} />
                  <strong>
                    {t('postsPage.platformEmptyTitle', {
                      platform: t(`postsPage.platforms.${activePlatform}`),
                    })}
                  </strong>
                  <p>{t('postsPage.platformEmptyDesc')}</p>
                  <Button
                    variant="secondary"
                    icon={<Icon name="sparkle" size={14} />}
                    disabled={working || !selectedFile}
                    onClick={() => requestQuote([activePlatform])}
                  >
                    {t('postsPage.generateThisPlatform', {
                      platform: t(`postsPage.platforms.${activePlatform}`),
                    })}
                  </Button>
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {quote && (
        <Dialog open onClose={() => setQuote(null)} title={t('flow.estimate')}>
          <p>
            {t('postsPage.quoteSummary', {
              platforms: quote.request.platforms
                .map((p) => t(`postsPage.platforms.${p}`))
                .join(', '),
              usd: quote.quote.usd.toLocaleString(i18n.language, { maximumFractionDigits: 6 }),
            })}
          </p>
          <div className="vm-posts-dialog-actions">
            <Button variant="primary" data-testid="posts-confirm-btn" onClick={confirmGenerate}>
              {t('scriptEditor.confirm')}
            </Button>
            <Button variant="secondary" onClick={() => setQuote(null)}>
              {t('scriptEditor.cancel')}
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
