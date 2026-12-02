import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SceneEdit } from '@core/project/scriptEditor';
import {
  ASSET_ROLES,
  ASSET_SIZES,
  ASSET_ZONES,
  type AssetRequest,
  type AssetRole,
  type AssetSize,
  type AssetZone,
} from '@core/project/scriptDraft';
import type { LibraryAsset } from '@core/library';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Icon } from '../../components/Icon';
import { InfoTip, Tooltip } from '../../components/Tooltip';
import { ArtworkPanel } from '../library/ArtworkPanel';

export function SceneAssetsBoard({
  api,
  scene,
  thumbnails,
  disabled,
  onReplace,
  onAdd,
  onUpdate,
  onRemove,
  onOptimize,
}: {
  api: VoxMotionApi;
  scene: SceneEdit;
  thumbnails: Record<number, string>;
  disabled?: boolean;
  onReplace: (slot: number, libraryId: number) => void;
  onAdd: (libraryId: number, request?: AssetRequest) => void;
  onUpdate: (slot: number, request: AssetRequest) => void;
  onRemove: (slot: number) => void;
  onOptimize?: () => void;
}) {
  const { t } = useTranslation();
  const [picker, setPicker] = useState<{ mode: 'replace' | 'add'; slot?: number } | null>(null);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<LibraryAsset[]>([]);
  const [pickerThumbs, setPickerThumbs] = useState<Record<number, string>>({});
  const [addRole, setAddRole] = useState<AssetRole | ''>('');
  const [addSize, setAddSize] = useState<AssetSize | ''>('');
  const [addZone, setAddZone] = useState<AssetZone | ''>('');
  const [showDraw, setShowDraw] = useState(false);

  useEffect(() => {
    if (!picker) return;
    let alive = true;
    const kinds: LibraryAsset['kind'][] = ['svg', 'image', 'map', 'music', 'sfx', 'ambience'];
    async function loadAll() {
      const collected: LibraryAsset[] = [];
      let offset = 0;
      const thumbQueue: LibraryAsset[] = [];
      let thumbWorkerRunning = false;
      const runThumbWorkers = () => {
        if (thumbWorkerRunning) return;
        thumbWorkerRunning = true;
        async function worker() {
          while (alive && thumbQueue.length > 0) {
            const item = thumbQueue.shift()!;
            const thumb = await api.libraryThumbnail(item.id).catch(() => '');
            if (alive && thumb) {
              setPickerThumbs((prev) => ({ ...prev, [item.id]: thumb }));
            }
          }
        }
        void Promise.all([worker(), worker(), worker(), worker()]).finally(() => {
          thumbWorkerRunning = false;
          if (alive && thumbQueue.length > 0) runThumbWorkers();
        });
      };
      while (alive && offset < 2000) {
        const res = await api
          .librarySearch({
            text: query.trim(),
            kinds,
            review: 'approved',
            limit: 100,
            offset,
          })
          .catch(() => null);
        if (!alive || !res) break;
        collected.push(...res.items);
        setItems([...collected]);
        for (const item of res.items) {
          if (!['music', 'sfx', 'ambience'].includes(item.kind)) thumbQueue.push(item);
        }
        runThumbWorkers();
        if (!res.more || res.items.length === 0) break;
        offset += res.items.length;
      }
    }
    void loadAll();
    return () => {
      alive = false;
    };
  }, [api, picker, query]);

  const requests = scene.assets?.requests ?? [];
  const matches = scene.assets?.matches ?? [];
  const director = scene.assets?.director;
  const report = scene.assets?.directorReport;
  const warnings = report?.warnings ?? [];
  const pruned = report?.prunedAssets ?? [];
  const autoFixes = report?.autoFixes ?? [];

  return (
    <div className="vm-scene-assets" data-testid={`scene-assets-${scene.id}`}>
      {(director || report) && (
        <div className="vm-director-panel" data-testid={`scene-director-${scene.id}`}>
          <div className="vm-director-pills">
            {director && (
              <>
                <span className="vm-pill vm-pill--accent">
                  {t(`storyboard.director.aesthetic.${director.aesthetic}`)}
                </span>
                <span className="vm-pill vm-pill--subtle">
                  {t(`storyboard.director.composition.${director.composition}`)}
                </span>
                <span className="vm-pill vm-pill--subtle">
                  {t(`storyboard.director.motionMode.${director.motionMode}`)}
                </span>
                {director.camera !== 'locked' && (
                  <span className="vm-pill vm-pill--subtle">
                    {t(`storyboard.director.camera.${director.camera}`)}
                  </span>
                )}
                {(director.titleMode === 'none' || !scene.onScreen.trim()) && (
                  <span className="vm-pill vm-pill--subtle">
                    {t('storyboard.director.titleHidden')}
                  </span>
                )}
              </>
            )}
            {report?.qualityScore !== undefined && (
              <span
                className={`vm-pill vm-mono ${
                  report.qualityScore >= 85
                    ? 'vm-pill--ok'
                    : report.qualityScore >= 70
                      ? 'vm-pill--accent'
                      : 'vm-pill--danger'
                }`}
                data-testid={`scene-director-score-${scene.id}`}
              >
                {t('storyboard.director.qualityScore', { score: report.qualityScore })}
              </span>
            )}
          </div>

          {warnings.length > 0 && (
            <ul
              className="vm-director-warnings"
              data-testid={`scene-director-warnings-${scene.id}`}
            >
              {warnings.map((w, wi) => (
                <li
                  key={`${w.code}-${wi}`}
                  className={`vm-director-warn vm-director-warn--${w.level}`}
                >
                  <span className="vm-director-warn__badge vm-mono">
                    {t(`storyboard.director.level.${w.level}`)}
                  </span>
                  <div className="vm-director-warn__copy">
                    <strong>{w.message}</strong>
                    <span>{t('storyboard.director.suggestionPrefix', { text: w.suggestion })}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {(pruned.length > 0 || autoFixes.length > 0) && (
            <div className="vm-director-notes">
              {pruned.length > 0 && (
                <details className="vm-director-details" data-testid={`scene-pruned-${scene.id}`}>
                  <summary>
                    {t('storyboard.director.prunedSummary', { count: pruned.length })}
                  </summary>
                  <ul>
                    {pruned.map((p, pi) => (
                      <li key={pi}>
                        <strong>{p.description}</strong> · {p.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {autoFixes.length > 0 && (
                <details
                  className="vm-director-details"
                  data-testid={`scene-autofixes-${scene.id}`}
                >
                  <summary>
                    {t('storyboard.director.autoFixesSummary', { count: autoFixes.length })}
                  </summary>
                  <ul>
                    {autoFixes.map((fix, fi) => (
                      <li key={fi}>{fix}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
        </div>
      )}

      <div className="vm-scene-assets__head">
        <span className="vm-meta-note">
          {t('storyboard.allAssets', { count: requests.length })}
        </span>
        <div className="vm-scene-assets__head-actions">
          {onOptimize && (
            <Tooltip content={t('tooltips.projects.directorOptimizeScene')} placement="top">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                icon={<Icon name="sparkle" size={14} />}
                disabled={disabled}
                data-testid={`scene-optimize-${scene.id}`}
                onClick={onOptimize}
              >
                {t('storyboard.director.optimizeScene')}
              </Button>
            </Tooltip>
          )}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            icon={<Icon name="plus" size={14} />}
            disabled={disabled}
            onClick={() => {
              setQuery('');
              setAddRole('');
              setAddSize('');
              setAddZone('');
              setPicker({ mode: 'add' });
            }}
          >
            {t('storyboard.addSlot')}
          </Button>
          <Tooltip content={t('tooltips.projects.drawAi')} placement="top" align="end">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              icon={<Icon name="wand" size={14} />}
              disabled={disabled}
              onClick={() => setShowDraw((v) => !v)}
            >
              {t('storyboard.drawAi')}
            </Button>
          </Tooltip>
        </div>
      </div>

      <div className="vm-asset-grid">
        {requests.map((req, idx) => {
          const match = matches[idx];
          const thumb = match ? thumbnails[match.id] : undefined;
          const isAudio = req.kind !== 'visual';
          return (
            <article
              key={`${scene.id}-slot-${idx}`}
              className={`vm-asset-card${match ? '' : ' vm-asset-card--missing'}`}
              data-testid={`scene-asset-slot-${idx}`}
            >
              <div className={`vm-asset-card__thumb${isAudio ? ' is-audio' : ''}`}>
                {thumb ? (
                  <img
                    src={thumb.startsWith('data:') ? thumb : `data:image/png;base64,${thumb}`}
                    alt={match?.name ?? ''}
                    loading="lazy"
                  />
                ) : (
                  <span className="vm-asset-card__placeholder">
                    <Icon name={isAudio ? 'music' : 'image'} size={18} />
                    <span>
                      {isAudio ? t(`cut.${req.kind}`) : (match?.name ?? t('scriptPage.missing'))}
                    </span>
                  </span>
                )}
              </div>
              <div className="vm-asset-card__body">
                {!isAudio ? (
                  <div className="vm-asset-card__controls">
                    <select
                      aria-label={t('storyboard.roleLabel')}
                      disabled={disabled}
                      value={req.role ?? 'hero'}
                      onChange={(e) => {
                        const role = e.target.value as AssetRole;
                        onUpdate(idx, {
                          ...req,
                          role,
                          size:
                            role === 'background'
                              ? 'full'
                              : req.size === 'full'
                                ? 'medium'
                                : req.size,
                          zone: role === 'background' ? 'center' : (req.zone ?? 'center'),
                        });
                      }}
                    >
                      {ASSET_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {t(`storyboard.role.${r}`)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={t('storyboard.sizeLabel')}
                      disabled={disabled}
                      value={req.size ?? (req.role === 'background' ? 'full' : 'medium')}
                      onChange={(e) => onUpdate(idx, { ...req, size: e.target.value as AssetSize })}
                    >
                      {ASSET_SIZES.map((s) => (
                        <option key={s} value={s}>
                          {t(`storyboard.size.${s}`)}
                        </option>
                      ))}
                    </select>
                    {req.role !== 'background' && (
                      <select
                        aria-label={t('storyboard.zoneLabel')}
                        disabled={disabled}
                        value={req.zone ?? 'center'}
                        onChange={(e) =>
                          onUpdate(idx, { ...req, zone: e.target.value as AssetZone })
                        }
                      >
                        {ASSET_ZONES.map((z) => (
                          <option key={z} value={z}>
                            {t(`storyboard.zone.${z}`)}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ) : (
                  <div className="vm-asset-card__badges">
                    <span className="vm-badge vm-badge--role-accent">{t(`cut.${req.kind}`)}</span>
                  </div>
                )}
                <strong className="vm-asset-card__name">
                  {match?.name ?? t('scriptPage.missing')}
                </strong>
                <p className="vm-asset-card__desc">{req.description}</p>
                {!isAudio && req.role !== 'background' && (
                  <div className="vm-asset-card__flags">
                    {req.essential && (
                      <span className="vm-badge vm-badge--role-hero">
                        {t('storyboard.essentialBadge')}
                      </span>
                    )}
                    <label className="vm-asset-card__overlap">
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={Boolean(req.intentionalOverlap)}
                        onChange={(e) =>
                          onUpdate(idx, { ...req, intentionalOverlap: e.target.checked })
                        }
                      />
                      <span>{t('storyboard.intentionalOverlap')}</span>
                    </label>
                    <InfoTip
                      content={t('tooltips.projects.intentionalOverlap')}
                      label={t('storyboard.intentionalOverlap')}
                    />
                  </div>
                )}
                {req.trigger && (
                  <p className="vm-asset-card__trigger">
                    {t('storyboard.triggerLabel', { trigger: req.trigger })}
                  </p>
                )}
              </div>
              <div className="vm-asset-card__actions">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={disabled}
                  onClick={() => {
                    setQuery(req.tags?.[0] ?? '');
                    setPicker({ mode: 'replace', slot: idx });
                  }}
                >
                  {t('storyboard.replace')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={t('storyboard.removeSlot')}
                  icon={<Icon name="trash" size={14} />}
                  disabled={disabled}
                  onClick={() => onRemove(idx)}
                />
              </div>
            </article>
          );
        })}
      </div>

      {showDraw && (
        <div className="vm-scene-assets__draw">
          <ArtworkPanel
            api={api}
            initialDescription={scene.title}
            defaultOpen
            onSelected={() => setShowDraw(false)}
          />
        </div>
      )}

      {picker && (
        <Dialog open onClose={() => setPicker(null)} title={t('storyboard.pickerTitle')}>
          <div className="vm-asset-picker">
            {picker.mode === 'add' && (
              <div className="vm-asset-picker__placement">
                <label>
                  <span>{t('storyboard.roleLabel')}</span>
                  <select
                    value={addRole}
                    onChange={(e) => setAddRole(e.target.value as AssetRole | '')}
                  >
                    <option value="">{t('storyboard.autoDetect')}</option>
                    {ASSET_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {t(`storyboard.role.${r}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>{t('storyboard.zoneLabel')}</span>
                  <select
                    value={addZone}
                    disabled={addRole === 'background'}
                    onChange={(e) => setAddZone(e.target.value as AssetZone | '')}
                  >
                    <option value="">{t('storyboard.autoAvoid')}</option>
                    {ASSET_ZONES.map((z) => (
                      <option key={z} value={z}>
                        {t(`storyboard.zone.${z}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>{t('storyboard.sizeLabel')}</span>
                  <select
                    value={addSize}
                    onChange={(e) => setAddSize(e.target.value as AssetSize | '')}
                  >
                    <option value="">{t('storyboard.autoDetect')}</option>
                    {ASSET_SIZES.map((s) => (
                      <option key={s} value={s}>
                        {t(`storyboard.size.${s}`)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            <input
              className="vm-asset-picker__search"
              type="search"
              aria-label={t('cut.search')}
              placeholder={t('storyboard.pickerSearch')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="vm-asset-picker__grid">
              {items.map((item) => {
                const thumb = pickerThumbs[item.id] ?? thumbnails[item.id];
                const isAudioItem = ['music', 'sfx', 'ambience'].includes(item.kind);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="vm-asset-picker__item"
                    onClick={() => {
                      const current = picker;
                      setPicker(null);
                      if (current.mode === 'replace' && current.slot !== undefined) {
                        onReplace(current.slot, item.id);
                      } else {
                        const kind: AssetRequest['kind'] =
                          item.kind === 'music'
                            ? 'music'
                            : item.kind === 'sfx'
                              ? 'sfx'
                              : item.kind === 'ambience'
                                ? 'ambience'
                                : 'visual';
                        const customRequest: AssetRequest | undefined =
                          kind === 'visual' && (addRole || addSize || addZone)
                            ? {
                                kind: 'visual',
                                category: item.categoryId ? String(item.categoryId) : 'objects',
                                description: item.name,
                                tags: [],
                                ...(addRole ? { role: addRole } : {}),
                                ...(addSize ? { size: addSize } : {}),
                                ...(addZone ? { zone: addZone } : {}),
                                trigger: '',
                              }
                            : undefined;
                        onAdd(item.id, customRequest);
                      }
                    }}
                  >
                    <div className={`vm-asset-picker__thumb${isAudioItem ? ' is-audio' : ''}`}>
                      {thumb ? (
                        <img
                          src={thumb.startsWith('data:') ? thumb : `data:image/png;base64,${thumb}`}
                          alt=""
                          loading="lazy"
                        />
                      ) : (
                        <Icon name={isAudioItem ? 'music' : 'image'} size={18} />
                      )}
                    </div>
                    <span className="vm-asset-picker__label">{item.name}</span>
                  </button>
                );
              })}
            </div>
            {!items.length && <p className="vm-meta-note">{t('storyboard.pickerEmpty')}</p>}
          </div>
        </Dialog>
      )}
    </div>
  );
}
