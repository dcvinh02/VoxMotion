import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import {
  LOGO_CORNER_PRESETS,
  defaultBrandSettings,
  type BrandSettingsPatch,
  type BrandState,
  type LogoCornerPreset,
} from '@core/brand';
import { VIDEO_FORMAT_IDS, VIDEO_FORMATS, type VideoFormat } from '@core/project/formats';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { Slider } from '../../components/Slider';
import { Switch } from '../../components/Switch';
import { Tooltip } from '../../components/Tooltip';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { text } from '../../feedback/types';
import './BrandPage.css';

const CORNER_KEYS: readonly LogoCornerPreset[] = [
  'topLeft',
  'topRight',
  'bottomLeft',
  'bottomRight',
  'center',
];

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function formatDimensions(w?: number, h?: number) {
  return w && h ? `${w}×${h}` : '';
}

function formatPercent(v: number) {
  return `${Math.round(v * 100)}%`;
}

function formatSeconds(v: number) {
  return `${Number(v.toFixed(1))}s`;
}

export function BrandPage({ api }: { api: VoxMotionApi }) {
  const { t } = useTranslation();
  const [brand, setBrand] = useState<BrandState>({
    settings: defaultBrandSettings(),
    logoPreviewUrl: null,
    introPreviewUrl: null,
  });
  const [previewFormat, setPreviewFormat] = useState<VideoFormat>('16:9');
  const [showSafeGuide, setShowSafeGuide] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedFlag, setSavedFlag] = useState(false);
  const [taskId, setTaskId] = useState<string>();
  const runTask = useRunTask();
  const task = useTask(taskId);
  const working = task?.status === 'running';

  const stageRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashSaved = useCallback(() => {
    setSavedFlag(true);
    if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
    savedBadgeTimerRef.current = setTimeout(() => setSavedFlag(false), 1800);
  }, []);

  useEffect(() => {
    let active = true;
    void api
      .brandGet()
      .then((res) => {
        if (!active) return;
        if (res.ok) setBrand(res.value);
        else setErrorMsg(res.error.message);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
    };
  }, [api]);

  const persistPatch = useCallback(
    (patch: BrandSettingsPatch, immediate = false) => {
      setErrorMsg('');
      setBrand((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          logo: { ...prev.settings.logo, ...(patch.logo ?? {}) },
          intro: { ...prev.settings.intro, ...(patch.intro ?? {}) },
        },
      }));
      const commit = () => {
        void api.brandUpdate(patch).then((res) => {
          if (res.ok) {
            setBrand(res.value);
            flashSaved();
          } else {
            setErrorMsg(res.error.message);
          }
        });
      };
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (immediate) commit();
      else saveTimerRef.current = setTimeout(commit, 160);
    },
    [api, flashSaved],
  );

  function uploadLogo() {
    setErrorMsg('');
    const op = runTask({
      title: text('brandPage.logo.uploadTitle'),
      category: 'system',
      run: () => api.brandUploadLogo(t('brandPage.logo.uploadTitle')),
    });
    setTaskId(op.id);
    void op.result.then((res) => {
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      if (res.value) {
        setBrand(res.value);
        flashSaved();
      }
    });
  }

  function clearLogo() {
    setErrorMsg('');
    const op = runTask({
      title: text('brandPage.logo.remove'),
      category: 'system',
      run: () => api.brandClearLogo(),
    });
    setTaskId(op.id);
    void op.result.then((res) => {
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      setBrand(res.value);
      flashSaved();
    });
  }

  function uploadIntro() {
    setErrorMsg('');
    const op = runTask({
      title: text('brandPage.intro.uploadTitle'),
      category: 'system',
      run: () => api.brandUploadIntro(t('brandPage.intro.uploadTitle')),
    });
    setTaskId(op.id);
    void op.result.then((res) => {
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      if (res.value) {
        setBrand(res.value);
        flashSaved();
      }
    });
  }

  function clearIntro() {
    setErrorMsg('');
    const op = runTask({
      title: text('brandPage.intro.remove'),
      category: 'system',
      run: () => api.brandClearIntro(),
    });
    setTaskId(op.id);
    void op.result.then((res) => {
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      setBrand(res.value);
      flashSaved();
    });
  }

  function startDragLogo(e: React.PointerEvent<HTMLDivElement>) {
    const stage = stageRef.current;
    if (!stage || !brand.logoPreviewUrl) return;
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const updateFromClient = (clientX: number, clientY: number, done: boolean) => {
      const rect = stage.getBoundingClientRect();
      const nx = Number(
        clamp((clientX - rect.left) / Math.max(1, rect.width), 0.04, 0.96).toFixed(3),
      );
      const ny = Number(
        clamp((clientY - rect.top) / Math.max(1, rect.height), 0.04, 0.96).toFixed(3),
      );
      if (done) {
        persistPatch({ logo: { x: nx, y: ny } }, true);
      } else {
        setBrand((prev) => ({
          ...prev,
          settings: { ...prev.settings, logo: { ...prev.settings.logo, x: nx, y: ny } },
        }));
      }
    };
    updateFromClient(e.clientX, e.clientY, false);
    target.onpointermove = (ev) => updateFromClient(ev.clientX, ev.clientY, false);
    target.onpointerup = (ev) => {
      target.onpointermove = null;
      target.onpointerup = null;
      updateFromClient(ev.clientX, ev.clientY, true);
    };
    target.onpointercancel = () => {
      target.onpointermove = null;
      target.onpointerup = null;
    };
  }

  const { logo, intro } = brand.settings;
  const hasLogo = Boolean(logo.file && brand.logoPreviewUrl);
  const hasIntro = Boolean(intro.file && brand.introPreviewUrl);
  const fmtSize = VIDEO_FORMATS[previewFormat];
  const logoDims = formatDimensions(logo.width, logo.height);
  const introDims = formatDimensions(intro.width, intro.height);

  return (
    <section className="vm-brand-page" data-testid="page-brand">
      <header className="vm-brand-header">
        <div>
          <h1>{t('nav.brand')}</h1>
          <p className="vm-brand-subtitle">{t('brandPage.subtitle')}</p>
        </div>
        <div className="vm-brand-status-bar">
          <span className={`vm-brand-pill ${logo.enabled && hasLogo ? 'is-on' : ''}`}>
            <Icon name="brand" size={14} />
            <span>
              {t(logo.enabled && hasLogo ? 'brandPage.status.logoOn' : 'brandPage.status.logoOff')}
            </span>
          </span>
          <span className={`vm-brand-pill ${intro.enabled && hasIntro ? 'is-on' : ''}`}>
            <Icon name="film" size={14} />
            <span>
              {t(
                intro.enabled && hasIntro
                  ? 'brandPage.status.introOn'
                  : 'brandPage.status.introOff',
              )}
            </span>
          </span>
          {savedFlag && (
            <span className="vm-brand-pill is-saved" role="status">
              <Icon name="check" size={13} />
              <span>{t('brandPage.saved')}</span>
            </span>
          )}
        </div>
      </header>

      {errorMsg && (
        <div className="vm-brand-alert" role="alert">
          <Icon name="alert" size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* SECTION 1: LOGO OVERLAY + LIVE INTERACTIVE PREVIEW */}
      <Card className="vm-brand-section" data-testid="brand-logo-section">
        <div className="vm-brand-section__head">
          <div className="vm-brand-section__title">
            <span className="vm-brand-section__icon">
              <Icon name="brand" size={18} />
            </span>
            <div>
              <h2>{t('brandPage.logo.title')}</h2>
              <p>{t('brandPage.logo.description')}</p>
            </div>
          </div>
          <Switch
            data-testid="brand-logo-toggle"
            label={t('brandPage.logo.enableLabel')}
            description={t('brandPage.logo.enableHint')}
            checked={logo.enabled && hasLogo}
            disabled={!hasLogo || working}
            onChange={(checked) => persistPatch({ logo: { enabled: checked } }, true)}
          />
        </div>

        <div className="vm-brand-logo-grid">
          {/* Left column: Upload + Corner presets + Fine sliders */}
          <div className="vm-brand-controls">
            <div className="vm-brand-upload-box">
              {hasLogo && brand.logoPreviewUrl ? (
                <div className="vm-brand-logo-card">
                  <div className="vm-brand-checkerboard">
                    <img src={brand.logoPreviewUrl} alt={logo.name} />
                  </div>
                  <div className="vm-brand-file-meta">
                    <strong data-testid="brand-logo-name">{logo.name}</strong>
                    <span className="vm-mono">{logoDims || t('brandPage.logo.formatsHint')}</span>
                  </div>
                  <div className="vm-brand-file-actions">
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Icon name="image" size={14} />}
                      disabled={working}
                      data-testid="brand-logo-upload"
                      onClick={uploadLogo}
                    >
                      {t('brandPage.logo.replace')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Icon name="trash" size={14} />}
                      disabled={working}
                      data-testid="brand-logo-clear"
                      onClick={clearLogo}
                    >
                      {t('brandPage.logo.remove')}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="vm-brand-empty-drop">
                  <span className="vm-brand-empty-drop__icon">
                    <Icon name="image" size={24} />
                  </span>
                  <strong>{t('brandPage.logo.emptyTitle')}</strong>
                  <p>{t('brandPage.logo.formatsHint')}</p>
                  <Button
                    variant="primary"
                    icon={<Icon name="plus" size={15} />}
                    disabled={working}
                    data-testid="brand-logo-upload"
                    onClick={uploadLogo}
                  >
                    {t('brandPage.logo.uploadButton')}
                  </Button>
                </div>
              )}
            </div>

            <div className="vm-brand-control-group">
              <span className="vm-brand-group-label">{t('brandPage.logo.quickPosition')}</span>
              <div className="vm-brand-corners">
                {CORNER_KEYS.map((corner) => {
                  const p = LOGO_CORNER_PRESETS[corner];
                  const active =
                    hasLogo && Math.abs(logo.x - p.x) < 0.02 && Math.abs(logo.y - p.y) < 0.02;
                  return (
                    <button
                      key={corner}
                      type="button"
                      disabled={!hasLogo || working}
                      data-testid={`brand-corner-${corner}`}
                      className={`vm-brand-corner-btn${active ? ' is-active' : ''}`}
                      onClick={() => persistPatch({ logo: { x: p.x, y: p.y } }, true)}
                    >
                      {t(`brandPage.logo.corners.${corner}`)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="vm-brand-sliders">
              <Slider
                label={t('brandPage.logo.posX')}
                value={logo.x}
                min={0.04}
                max={0.96}
                step={0.01}
                disabled={!hasLogo || working}
                formatValue={formatPercent}
                onChange={(x) => persistPatch({ logo: { x } })}
              />
              <Slider
                label={t('brandPage.logo.posY')}
                value={logo.y}
                min={0.04}
                max={0.96}
                step={0.01}
                disabled={!hasLogo || working}
                formatValue={formatPercent}
                onChange={(y) => persistPatch({ logo: { y } })}
              />
              <Slider
                label={t('brandPage.logo.scale')}
                value={logo.scale}
                min={0.04}
                max={0.45}
                step={0.01}
                disabled={!hasLogo || working}
                formatValue={formatPercent}
                onChange={(scale) => persistPatch({ logo: { scale } })}
              />
              <Slider
                label={t('brandPage.logo.opacity')}
                value={logo.opacity}
                min={0.1}
                max={1}
                step={0.02}
                disabled={!hasLogo || working}
                formatValue={formatPercent}
                onChange={(opacity) => persistPatch({ logo: { opacity } })}
              />
            </div>
          </div>

          {/* Right column: Interactive Video Frame Preview */}
          <div className="vm-brand-preview-pane">
            <div className="vm-brand-preview-bar">
              <div
                className="vm-brand-format-pills"
                role="group"
                aria-label={t('brandPage.logo.previewFormat')}
              >
                {VIDEO_FORMAT_IDS.map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    data-testid={`brand-preview-format-${fmt}`}
                    className={previewFormat === fmt ? 'is-active' : ''}
                    onClick={() => setPreviewFormat(fmt)}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
              <Tooltip content={t('tooltips.brand.safeArea')} placement="top" align="end">
                <button
                  type="button"
                  className={`vm-brand-guide-btn${showSafeGuide ? ' is-active' : ''}`}
                  onClick={() => setShowSafeGuide((v) => !v)}
                >
                  {t('brandPage.logo.safeArea')}
                </button>
              </Tooltip>
            </div>

            <div className="vm-brand-stage-wrap">
              <div
                ref={stageRef}
                className="vm-brand-stage"
                data-testid="brand-logo-preview-stage"
                style={
                  {
                    aspectRatio: `${fmtSize.width} / ${fmtSize.height}`,
                    '--stage-ratio': fmtSize.width / fmtSize.height,
                  } as CSSProperties
                }
              >
                {/* Simulated Vox Paper Explainer Frame so user can gauge logo contrast & placement */}
                <div className="vm-brand-stage__paper" aria-hidden="true">
                  <div className="vm-brand-stage__headline">
                    {t('brandPage.logo.sampleHeadline')}
                  </div>
                  <div className="vm-brand-stage__visual-card">
                    <span className="vm-brand-stage__circle" />
                    <span className="vm-brand-stage__bars">
                      <i />
                      <i />
                      <i />
                    </span>
                  </div>
                  <div className="vm-brand-stage__subtitle">
                    {t('brandPage.logo.sampleSubtitle')}
                  </div>
                </div>

                {showSafeGuide && <div className="vm-brand-stage__safe" aria-hidden="true" />}

                {hasLogo && brand.logoPreviewUrl ? (
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={t('brandPage.logo.dragHint')}
                    data-testid="brand-logo-overlay"
                    className={`vm-brand-logo-overlay${logo.enabled ? '' : ' is-muted'}`}
                    style={{
                      left: `${logo.x * 100}%`,
                      top: `${logo.y * 100}%`,
                      width: `${logo.scale * 100}%`,
                      opacity: logo.opacity,
                    }}
                    onPointerDown={startDragLogo}
                    onKeyDown={(e) => {
                      const step = 0.02;
                      if (e.key === 'ArrowLeft')
                        persistPatch({ logo: { x: clamp(logo.x - step, 0.04, 0.96) } }, true);
                      else if (e.key === 'ArrowRight')
                        persistPatch({ logo: { x: clamp(logo.x + step, 0.04, 0.96) } }, true);
                      else if (e.key === 'ArrowUp')
                        persistPatch({ logo: { y: clamp(logo.y - step, 0.04, 0.96) } }, true);
                      else if (e.key === 'ArrowDown')
                        persistPatch({ logo: { y: clamp(logo.y + step, 0.04, 0.96) } }, true);
                    }}
                  >
                    <img src={brand.logoPreviewUrl} alt={logo.name} draggable={false} />
                  </div>
                ) : (
                  <div className="vm-brand-stage__placeholder">
                    <span>{t('brandPage.logo.previewEmpty')}</span>
                  </div>
                )}
              </div>
            </div>

            <p className="vm-brand-preview-hint">
              <Icon name="info" size={14} />
              <span>
                {hasLogo
                  ? logo.enabled
                    ? t('brandPage.logo.dragHint')
                    : t('brandPage.logo.disabledHint')
                  : t('brandPage.logo.noAiNote')}
              </span>
            </p>
          </div>
        </div>
      </Card>

      {/* SECTION 2: OPENING INTRO IMAGE / VIDEO */}
      <Card className="vm-brand-section" data-testid="brand-intro-section">
        <div className="vm-brand-section__head">
          <div className="vm-brand-section__title">
            <span className="vm-brand-section__icon">
              <Icon name="film" size={18} />
            </span>
            <div>
              <h2>{t('brandPage.intro.title')}</h2>
              <p>{t('brandPage.intro.description')}</p>
            </div>
          </div>
          <Switch
            data-testid="brand-intro-toggle"
            label={t('brandPage.intro.enableLabel')}
            description={t('brandPage.intro.enableHint')}
            checked={intro.enabled && hasIntro}
            disabled={!hasIntro || working}
            onChange={(checked) => persistPatch({ intro: { enabled: checked } }, true)}
          />
        </div>

        <div className="vm-brand-intro-grid">
          <div className="vm-brand-controls">
            <div className="vm-brand-upload-box">
              {hasIntro ? (
                <div className="vm-brand-intro-meta-card">
                  <div className="vm-brand-file-meta">
                    <strong data-testid="brand-intro-name">{intro.name}</strong>
                    <div className="vm-brand-badges">
                      <span className="vm-brand-badge">
                        {t(
                          intro.kind === 'video'
                            ? 'brandPage.intro.kindVideo'
                            : 'brandPage.intro.kindImage',
                        )}
                      </span>
                      <span className="vm-brand-badge vm-mono">
                        {formatSeconds(intro.durationSeconds)}
                      </span>
                      {introDims && <span className="vm-brand-badge vm-mono">{introDims}</span>}
                      {intro.kind === 'video' && (
                        <span className="vm-brand-badge">
                          {t(
                            intro.hasAudio
                              ? 'brandPage.intro.withAudio'
                              : 'brandPage.intro.silentAudio',
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="vm-brand-file-actions">
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Icon name="film" size={14} />}
                      disabled={working}
                      data-testid="brand-intro-upload"
                      onClick={uploadIntro}
                    >
                      {t('brandPage.intro.replace')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Icon name="trash" size={14} />}
                      disabled={working}
                      data-testid="brand-intro-clear"
                      onClick={clearIntro}
                    >
                      {t('brandPage.intro.remove')}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="vm-brand-empty-drop">
                  <span className="vm-brand-empty-drop__icon">
                    <Icon name="film" size={24} />
                  </span>
                  <strong>{t('brandPage.intro.emptyTitle')}</strong>
                  <p>{t('brandPage.intro.formatsHint')}</p>
                  <Button
                    variant="primary"
                    icon={<Icon name="plus" size={15} />}
                    disabled={working}
                    data-testid="brand-intro-upload"
                    onClick={uploadIntro}
                  >
                    {t('brandPage.intro.uploadButton')}
                  </Button>
                </div>
              )}
            </div>

            {hasIntro && intro.kind === 'image' && (
              <Slider
                label={t('brandPage.intro.durationLabel')}
                value={intro.durationSeconds}
                min={1}
                max={10}
                step={0.5}
                disabled={working}
                formatValue={formatSeconds}
                onChange={(durationSeconds) => persistPatch({ intro: { durationSeconds } })}
              />
            )}

            <p className="vm-brand-note">
              <Icon name="info" size={14} />
              <span>{t('brandPage.intro.exportNote')}</span>
            </p>
          </div>

          <div className="vm-brand-intro-preview" data-testid="brand-intro-preview">
            {hasIntro && brand.introPreviewUrl ? (
              intro.kind === 'video' ? (
                <video
                  key={brand.introPreviewUrl}
                  src={brand.introPreviewUrl}
                  controls
                  playsInline
                  preload="metadata"
                />
              ) : (
                <img src={brand.introPreviewUrl} alt={intro.name} />
              )
            ) : (
              <div className="vm-brand-intro-empty">
                <Icon name="play" size={28} />
                <span>{t('brandPage.intro.previewEmpty')}</span>
              </div>
            )}
          </div>
        </div>
      </Card>
    </section>
  );
}
