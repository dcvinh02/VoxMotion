import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SceneEdit } from '@core/project/scriptEditor';
import type { LibraryAsset } from '@core/library';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { ArtworkPanel } from '../library/ArtworkPanel';

export function SceneAssetsBoard({
  api,
  scene,
  thumbnails,
  disabled,
  onReplace,
  onAdd,
  onRemove,
}: {
  api: VoxMotionApi;
  scene: SceneEdit;
  thumbnails: Record<number, string>;
  disabled?: boolean;
  onReplace: (slot: number, libraryId: number) => void;
  onAdd: (libraryId: number) => void;
  onRemove: (slot: number) => void;
}) {
  const { t } = useTranslation();
  const [picker, setPicker] = useState<{ mode: 'replace' | 'add'; slot?: number } | null>(null);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<LibraryAsset[]>([]);
  const [pickerThumbs, setPickerThumbs] = useState<Record<number, string>>({});
  const [showDraw, setShowDraw] = useState(false);

  useEffect(() => {
    if (!picker) return;
    let alive = true;
    void api
      .librarySearch({
        text: query,
        kinds: ['svg', 'image', 'map', 'music', 'sfx', 'ambience'],
        review: 'approved',
        limit: 48,
      })
      .then(
        async (res) => {
          if (!alive) return;
          setItems(res.items);
          for (const item of res.items) {
            if (!alive) break;
            if (['music', 'sfx', 'ambience'].includes(item.kind)) continue;
            const thumb = await api.libraryThumbnail(item.id).catch(() => '');
            if (alive && thumb) {
              setPickerThumbs((prev) => ({ ...prev, [item.id]: thumb }));
            }
          }
        },
        () => undefined,
      );
    return () => {
      alive = false;
    };
  }, [api, picker, query]);

  const requests = scene.assets?.requests ?? [];
  const matches = scene.assets?.matches ?? [];

  return (
    <div className="vm-scene-assets" data-testid={`scene-assets-${scene.id}`}>
      <div className="vm-scene-assets__head">
        <strong>{t('storyboard.allAssets', { count: requests.length })}</strong>
        <div className="vm-scene-assets__head-actions">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={disabled}
            onClick={() => {
              setQuery('');
              setPicker({ mode: 'add' });
            }}
          >
            {t('storyboard.addSlot')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={() => setShowDraw((v) => !v)}
          >
            {t('storyboard.drawAi')}
          </Button>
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
              <div className="vm-asset-card__thumb">
                {thumb ? (
                  <img
                    src={`data:image/png;base64,${thumb}`}
                    alt={match?.name ?? ''}
                    loading="lazy"
                  />
                ) : (
                  <span className="vm-asset-card__placeholder">
                    {isAudio ? t(`cut.${req.kind}`) : t('scriptPage.missing')}
                  </span>
                )}
              </div>
              <div className="vm-asset-card__body">
                <div className="vm-asset-card__badges">
                  {req.role && (
                    <span className={`vm-badge vm-badge--role-${req.role}`}>
                      {t(`storyboard.role.${req.role}`)}
                    </span>
                  )}
                  {req.size && <span className="vm-badge">{t(`storyboard.size.${req.size}`)}</span>}
                  {req.zone && <span className="vm-badge">{t(`storyboard.zone.${req.zone}`)}</span>}
                </div>
                <strong className="vm-asset-card__name">
                  {match?.name ?? t('scriptPage.missing')}
                </strong>
                <p className="vm-asset-card__desc">{req.description}</p>
                <p className="vm-asset-card__trigger">
                  {req.trigger
                    ? t('storyboard.triggerLabel', { trigger: req.trigger })
                    : t('storyboard.noTrigger')}
                </p>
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
                  disabled={disabled}
                  onClick={() => onRemove(idx)}
                >
                  {t('storyboard.removeSlot')}
                </Button>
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
            <input
              className="vm-asset-picker__search"
              aria-label={t('cut.search')}
              placeholder={t('storyboard.pickerSearch')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="vm-asset-picker__grid">
              {items.map((item) => {
                const thumb = pickerThumbs[item.id] ?? thumbnails[item.id];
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
                        onAdd(item.id);
                      }
                    }}
                  >
                    <div className="vm-asset-picker__thumb">
                      {thumb ? (
                        <img src={`data:image/png;base64,${thumb}`} alt="" loading="lazy" />
                      ) : (
                        <span>{item.kind}</span>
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
