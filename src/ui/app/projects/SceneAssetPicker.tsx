import { ImportReview } from '../library/ImportReview';
import { ArtworkPanel } from '../library/ArtworkPanel';
import { useEffect, useState } from 'react';
import type { LibraryAsset, LibraryCategory } from '@core/library';
import type { SceneEdit } from '@core/project/scriptEditor';
import type { VoxMotionApi } from '../../../preload/api';
import { Dialog } from '../../components/Dialog';
import { useTranslation } from 'react-i18next';

type Request = NonNullable<SceneEdit['assets']>['requests'][number];

export function AssetThumbnail({ api, id }: { api: VoxMotionApi; id: number }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let active = true;
    void api.libraryThumbnail(id).then(
      (value) => {
        if (active) setUrl(value);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [api, id]);
  return url ? (
    <img className="vm-scene-thumb" src={'data:image/png;base64,' + url} alt="" />
  ) : null;
}

export function SceneAssetPicker({
  api,
  request,
  onClose,
  onPick,
  onPending,
  usedIds,
  initialMode,
  projectStyle,
}: {
  api: VoxMotionApi;
  request: Request;
  onClose: () => void;
  onPending: (pending: boolean) => void;
  usedIds: number[];
  projectStyle?: string;
  initialMode?: 'browse' | 'import' | 'art';
  onPick: (id: number) => Promise<boolean>;
}) {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState<'browse' | 'import' | 'art'>(initialMode ?? 'browse');
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState('');
  const [categoryId, setCategory] = useState<number>();
  const [categories, setCategories] = useState<LibraryCategory[]>([]);
  const [suggestions, setSuggestions] = useState<LibraryAsset[]>([]);
  const [results, setResults] = useState<LibraryAsset[]>([]);
  const [error, setError] = useState(false);
  const [cutout, setCutout] = useState(false);
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  useEffect(() => {
    let active = true;
    const kinds = request.kind === 'visual' ? (['image', 'svg', 'map'] as const) : [request.kind];
    void Promise.all([
      api.libraryCandidates({ kinds: [...kinds], text: request.description, limit: 12 }),
      request.tags.length
        ? api.libraryCandidates({ kinds: [...kinds], text: request.tags.join(' '), limit: 12 })
        : undefined,
      api.libraryCategories(),
    ]).then(
      ([matches, tagged, tree]) => {
        if (!active) return;
        setSuggestions([
          ...new Map(
            [...matches.items, ...(tagged?.items ?? [])].map((item) => [item.id, item]),
          ).values(),
        ]);
        setCategories(tree);
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [api, request]);
  useEffect(() => {
    let active = true;
    const kinds = request.kind === 'visual' ? (['image', 'svg', 'map'] as const) : [request.kind];
    const timer = setTimeout(() => {
      void api
        .librarySearch({
          kinds: [...kinds],
          text: query,
          categoryId,
          review: 'approved',
          labels: cutout ? ['Tách nền'] : [],
          limit: 24,
          offset,
        })
        .then(
          (page) => {
            if (active) {
              setResults(page.items);
              setMore(page.more);
            }
          },
          () => {
            if (active) setError(true);
          },
        );
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, request, query, categoryId, offset, refresh, cutout]);
  const tiles = (items: LibraryAsset[]) => (
    <div className="vm-scene-tiles">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() =>
            void onPick(item.id).then((ok) => {
              if (!ok) setError(true);
            })
          }
        >
          <AssetThumbnail api={api} id={item.id} />
          <span>{item.name}</span>
        </button>
      ))}
    </div>
  );
  return (
    <Dialog open title={request.description} onClose={onClose}>
      <div className="vm-script__actions">
        <button type="button" onClick={() => setMode('browse')}>
          {t('sceneAssets.browse')}
        </button>
        <button type="button" onClick={() => setMode('import')}>
          {t('sceneAssets.import')}
        </button>
        <button type="button" disabled={request.kind !== 'visual'} onClick={() => setMode('art')}>
          {t('artwork.title')}
        </button>
      </div>
      {mode === 'import' && (
        <ImportReview
          api={api}
          categories={categories}
          onChange={() => setRefresh((value) => value + 1)}
          onStaged={onPending}
          onApproved={(ids) => {
            if (ids.length === 1)
              void onPick(ids[0]!).then((ok) => {
                if (!ok) setMode('browse');
              });
            else setMode('browse');
          }}
        />
      )}
      {mode === 'art' && (
        <ArtworkPanel
          api={api}
          initialDescription={request.description}
          onStaged={() => {
            onPending(true);
            setMode('import');
          }}
        />
      )}
      {mode === 'browse' && (
        <>
          <h3>{t('sceneAssets.suggestions')}</h3>
          {tiles(
            [...suggestions]
              .sort((a, b) => {
                const score = (item: LibraryAsset) =>
                  Number(!usedIds.includes(item.id)) * 4 +
                  Number(
                    !!projectStyle &&
                      projectStyle !== 'default' &&
                      [item.source, ...item.labels.vi, ...item.labels.en].some((value) =>
                        value.toLowerCase().includes(projectStyle.toLowerCase()),
                      ),
                  ) *
                    2 +
                  Number(
                    categories.some(
                      (node) => node.id === item.categoryId && node.slug === request.category,
                    ),
                  ) *
                    2 +
                  Number((item.visited ?? 0) < Date.now() - 7 * 86400000);
                return score(b) - score(a);
              })
              .slice(0, 12),
          )}
          {request.kind === 'visual' && (
            <button
              type="button"
              aria-pressed={cutout}
              onClick={() => {
                setCutout(!cutout);
                setOffset(0);
              }}
            >
              {t('sceneAssets.cutout')}
            </button>
          )}
          <label>
            {t('cut.search')}
            <input
              value={query}
              onChange={(event) => {
                setOffset(0);
                setQuery(event.target.value);
              }}
            />
          </label>
          <nav aria-label={t('sceneAssets.categories')} className="vm-scene-categories">
            <button
              type="button"
              aria-pressed={!categoryId}
              onClick={() => {
                setOffset(0);
                setCategory(undefined);
              }}
            >
              {t('sceneAssets.categories')}
            </button>
            {categories
              .filter((node) =>
                request.kind === 'visual'
                  ? ['images', 'maps'].includes(node.root)
                  : node.root === request.kind,
              )
              .map((node) => (
                <button
                  type="button"
                  key={node.id}
                  aria-pressed={categoryId === node.id}
                  style={{ paddingInlineStart: node.path.split('/').length * 10 }}
                  onClick={() => {
                    setOffset(0);
                    setCategory(node.id);
                  }}
                >
                  {i18n.language === 'vi' ? node.vi : node.en}
                </button>
              ))}
          </nav>
          {tiles(results)}
          <div className="vm-script__actions">
            <button type="button" disabled={!offset} onClick={() => setOffset(offset - 24)}>
              ‹
            </button>
            <button type="button" disabled={!more} onClick={() => setOffset(offset + 24)}>
              ›
            </button>
          </div>
        </>
      )}
      {error && <p role="alert">{t('cut.invalid')}</p>}
    </Dialog>
  );
}
