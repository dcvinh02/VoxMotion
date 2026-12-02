import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  LIBRARY_ASSET_MIME,
  categoryEdit,
  type CategoryEdit,
  type LibraryAsset,
  type LibraryCategory,
  type LibraryChange,
  type LibraryOverview,
  type LibraryQuery,
} from '@core/library';
import { defaultBreathing, evaluateMotion, MOTIONS } from '@core/motion';
import { categoryRoot, isImportAudio } from '@core/libraryImport';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { Input } from '../../components/Input';
import { Tooltip } from '../../components/Tooltip';
import { useRunTask } from '../../feedback/TaskContext';
import { text } from '../../feedback/types';
import { ImportReview } from './ImportReview';
import { ArtworkPanel } from './ArtworkPanel';
import './LibraryPage.css';

const PAGE = 96;
const TABS = {
  all: undefined,
  image: ['image', 'svg'],
  audio: ['music', 'sfx', 'ambience', 'voice'],
  text: ['text-style', 'font'],
  map: ['map'],
  pending: undefined,
  trash: undefined,
} satisfies Record<string, LibraryQuery['kinds']>;
const SUBTABS = {
  audio: ['music', 'sfx', 'ambience', 'voice'],
  text: ['text-style', 'font'],
} as const;
type Tab = keyof typeof TABS;
const emptyOverview: LibraryOverview = {
  counts: {},
  collections: [],
  sources: [],
  moods: [],
  colors: [],
};

export function LibraryPage({ api }: { api: VoxMotionApi }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'vi';
  const categoryCount = new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  });
  const run = useRunTask();
  const [tab, setTab] = useState<Tab>('all');
  const [subtab, setSubtab] = useState<LibraryAsset['kind']>();
  const [categories, setCategories] = useState<LibraryCategory[]>([]);
  const [model, setModel] = useState(false);
  const [overview, setOverview] = useState(emptyOverview);
  const [categoryId, setCategoryId] = useState<number>();
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  const [filter, setFilter] = useState<LibraryQuery>({});
  const [query, setQuery] = useState<LibraryQuery>({});
  const [revision, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const [indexed, setIndexed] = useState<number>();
  const [edit, setEdit] = useState<CategoryEdit | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [detail, setDetail] = useState<LibraryAsset>();
  const [projects, setProjects] = useState<string[]>([]);
  const [breathing, setBreathing] = useState(false);
  const [bulkCategory, setBulkCategory] = useState('');
  const [bulkTags, setBulkTags] = useState('');
  const [detailTags, setDetailTags] = useState({ vi: '', en: '' });
  const [license, setLicense] = useState('');
  const [collection, setCollection] = useState('');
  const [playing, setPlaying] = useState<number>();
  const playback = useRef<HTMLAudioElement | null>(null);
  const playToken = useRef(0);
  const scroll = useRef<HTMLDivElement>(null);
  const previewImage = useRef<HTMLImageElement>(null);
  const [viewport, setViewport] = useState({ width: 480, height: 560 });
  const [top, setTop] = useState(0);
  const [cardSize, setCardSize] = useState(144);
  const [batch, setBatch] = useState<{
    query: LibraryQuery;
    revision: number;
    total: number;
    pages: Record<number, LibraryAsset[]>;
  }>();
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const thumbnails = useRef(new Map<number, string>());
  const columns = Math.max(1, Math.floor((viewport.width + 8) / (cardSize + 8)));
  const rowHeight = Math.ceil((((viewport.width + 8) / columns - 8) * 156) / 240) + 54;
  const validBatch = batch?.query === query && batch.revision === revision ? batch : undefined;
  const total = validBatch?.total ?? 0;
  const first = Math.max(0, (Math.floor(top / rowHeight) - 2) * columns);
  const end = Math.min(total, (Math.ceil((top + viewport.height) / rowHeight) + 2) * columns);
  const firstPage = Math.floor(first / PAGE);
  const lastPage = Math.max(firstPage, Math.floor(Math.max(0, end - 1) / PAGE));
  const current = categories.find(({ id }) => id === categoryId);
  const currentKinds = subtab ? [subtab] : TABS[tab];
  const roots = currentKinds ? new Set(currentKinds.map(categoryRoot)) : undefined;
  const visible = Array.from({ length: Math.max(0, end - first) }, (_, i) => {
    const index = first + i;
    return { index, asset: validBatch?.pages[Math.floor(index / PAGE)]?.[index % PAGE] };
  });
  const thumbIds = [
    ...new Set([
      ...visible.flatMap(({ asset }) => (asset ? [asset.id] : [])),
      ...(detail ? [detail.id] : []),
    ]),
  ].join(',');

  useEffect(() => {
    let active = true;
    void Promise.all([api.libraryCategories(), api.libraryOverview(), api.libraryModel()]).then(
      ([tree, info, localModel]) => {
        if (active) {
          setCategories(tree);
          setOverview(info);
          setModel(localModel);
        }
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [api, revision]);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (scroll.current) scroll.current.scrollTop = 0;
      setTop(0);
      setQuery({
        ...filter,
        categoryId,
        kinds: subtab ? [subtab] : TABS[tab],
        review: tab === 'pending' ? 'pending' : filter.review,
        trash: tab === 'trash',
      });
    }, 120);
    return () => clearTimeout(timer);
  }, [filter, categoryId, tab, subtab]);
  useEffect(() => {
    const element = scroll.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setViewport({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let live = true;
    const range = validBatch
      ? Array.from({ length: lastPage - firstPage + 1 }, (_, i) => firstPage + i)
      : [0];
    for (const page of range) {
      if (validBatch?.pages[page]) continue;
      void api
        .librarySearch({
          ...query,
          count: page === 0 && !validBatch,
          limit: PAGE,
          offset: page * PAGE,
        })
        .then(
          (result) => {
            if (!live) return;
            setFailed(false);
            setBatch((old) => {
              const existing = old?.query === query && old.revision === revision ? old : undefined;
              return {
                query,
                revision,
                total: result.total ?? existing?.total ?? result.items.length,
                pages: {
                  ...Object.fromEntries(
                    Object.entries(existing?.pages ?? {}).filter(
                      ([key]) => Math.abs(Number(key) - page) <= 4,
                    ),
                  ),
                  [page]: result.items,
                },
              };
            });
          },
          () => {
            if (live) setFailed(true);
          },
        );
    }
    return () => {
      live = false;
    };
  }, [api, query, revision, firstPage, lastPage, validBatch]);
  useEffect(() => {
    let live = true;
    void (async () => {
      const ids = thumbIds ? thumbIds.split(',').map(Number) : [];
      const images: Record<number, string> = {};
      for (const id of ids) {
        if (!live) break;
        let png = thumbnails.current.get(id);
        if (!png) {
          png = await api.libraryThumbnail(id).catch(() => '');
          if (png) {
            if (thumbnails.current.size >= 192)
              thumbnails.current.delete(thumbnails.current.keys().next().value!);
            thumbnails.current.set(id, png);
          }
        }
        if (png && live) {
          images[id] = png;
          setThumbs((previous) => ({ ...previous, ...images }));
        }
      }
      if (live) setThumbs(images);
    })();
    return () => {
      live = false;
    };
  }, [api, thumbIds]);
  useEffect(
    () => () => {
      playToken.current++;
      playback.current?.pause();
    },
    [],
  );
  useEffect(() => {
    let live = true;
    if (detail)
      void api.libraryProjects(detail.id).then(
        (values) => {
          if (live) setProjects(values);
        },
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [api, detail]);

  useEffect(() => {
    const image = previewImage.current;
    if (
      !breathing ||
      !detail ||
      !image ||
      typeof image.animate !== 'function' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const preset = defaultBreathing(detail.parts[0]?.type);
    if (!preset) return;
    const frames = MOTIONS[preset].ranges.frames?.[1] ?? 60;
    const size = image.clientWidth;
    const animation = image.animate(
      Array.from({ length: 33 }, (_, step) => {
        const motion = evaluateMotion(preset, (frames * step) / 32);
        return {
          transform: `translate(${motion.x * size}px, ${motion.y * size}px) scale(${motion.scale}) rotate(${motion.rotate}deg)`,
        };
      }),
      { duration: (frames * 1000) / 30, iterations: Infinity },
    );
    return () => animation.cancel();
  }, [breathing, detail, thumbs]);

  const refresh = () => setRevision((value) => value + 1);
  const patch = (value: LibraryQuery) => setFilter((old) => ({ ...old, ...value }));
  const stop = () => {
    playToken.current++;
    playback.current?.pause();
    playback.current = null;
    setPlaying(undefined);
  };
  const listen = (asset: LibraryAsset) => {
    stop();
    if (playing === asset.id) return;
    const token = playToken.current;
    setPlaying(asset.id);
    void api.libraryPreview(asset.id).then(
      (base64) => {
        if (token !== playToken.current) return;
        const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
        const sound = new Audio(url);
        const release = () => URL.revokeObjectURL(url);
        sound.addEventListener('pause', release, { once: true });
        sound.addEventListener(
          'ended',
          () => {
            release();
            if (token === playToken.current) setPlaying(undefined);
          },
          { once: true },
        );
        playback.current = sound;
        void sound.play().catch(() => {
          release();
          if (token === playToken.current) stop();
        });
      },
      () => {
        if (token === playToken.current) stop();
      },
    );
  };
  const change = (input: LibraryChange, after: () => void = refresh) => {
    void run({
      title: text('libraryBrowse.save'),
      category: 'library',
      run: () => api.libraryChange(input),
    }).result.then(after, () => undefined);
  };
  const show = (asset: LibraryAsset) => {
    setDetail(asset);
    setLicense(asset.license);
    setDetailTags({ vi: asset.labels.vi.join(', '), en: asset.labels.en.join(', ') });
    setProjects([]);
    setBreathing(false);
    void api.libraryChange({ ids: [asset.id], visit: true }).catch(() => undefined);
  };
  const switchTab = (value: Tab) => {
    stop();
    setTab(value);
    setSubtab(undefined);
    setCategoryId(undefined);
    setDetail(undefined);
    setSelected([]);
  };
  const compatible = visible.flatMap(({ asset }) =>
    asset && selected.includes(asset.id) ? [categoryRoot(asset.kind)] : [],
  );
  const parseTags = (value: string) =>
    value
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
  const editedLabels = { vi: parseTags(detailTags.vi), en: parseTags(detailTags.en) };
  const tags = () =>
    bulkTags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
  const onSpace = (event: KeyboardEvent, asset: LibraryAsset) => {
    if (event.key === ' ' && isImportAudio(asset.kind)) {
      event.preventDefault();
      listen(asset);
    }
  };
  const tree = (parent: number | null, depth = 0): React.ReactNode =>
    categories
      .filter((item) => item.parentId === parent && (!roots || roots.has(item.root)))
      .map((item) => {
        const children = categories.some(({ parentId }) => parentId === item.id);
        return (
          <div key={item.id}>
            <div className="vm-library__branch" style={{ paddingInlineStart: depth * 10 }}>
              {children ? (
                <button
                  className="vm-library__twisty"
                  type="button"
                  aria-label={item[locale]}
                  aria-expanded={!collapsed.has(item.id)}
                  onClick={() =>
                    setCollapsed((old) => {
                      const next = new Set(old);
                      if (next.has(item.id)) next.delete(item.id);
                      else next.add(item.id);
                      return next;
                    })
                  }
                >
                  {collapsed.has(item.id) ? '▸' : '▾'}
                </button>
              ) : (
                <span className="vm-library__twisty" aria-hidden="true" />
              )}
              <button
                type="button"
                className="vm-library__category"
                aria-pressed={categoryId === item.id}
                onClick={() => setCategoryId(item.id)}
              >
                <span title={item[locale]}>{item[locale]}</span>
                <small title={String(overview.counts[item.id] ?? 0)}>
                  {categoryCount.format(overview.counts[item.id] ?? 0)}
                </small>
              </button>
            </div>
            {children && !collapsed.has(item.id) && tree(item.id, depth + 1)}
          </div>
        );
      });

  return (
    <div className="vm-page vm-library" data-testid="page-library">
      <h1 className="vm-page__title">{t('nav.library')}</h1>
      <nav className="vm-settings__actions" aria-label={t('nav.library')}>
        {(Object.keys(TABS) as Tab[]).map((key) => (
          <Button
            key={key}
            size="sm"
            aria-pressed={tab === key}
            variant={tab === key ? 'primary' : 'ghost'}
            onClick={() => switchTab(key)}
          >
            {t(`libraryBrowse.tabs.${key}`)}
          </Button>
        ))}
      </nav>
      {tab === 'image' && <ArtworkPanel api={api} />}
      {(tab === 'audio' || tab === 'text') && (
        <div className="vm-settings__actions">
          <Button
            size="sm"
            aria-pressed={!subtab}
            onClick={() => {
              setSubtab(undefined);
              setCategoryId(undefined);
            }}
          >
            {t('libraryPage.all')}
          </Button>
          {SUBTABS[tab].map((kind) => (
            <Button
              size="sm"
              key={kind}
              aria-pressed={subtab === kind}
              onClick={() => {
                setSubtab(kind);
                setCategoryId(undefined);
              }}
            >
              {t(`libraryImport.kinds.${kind}`)}
            </Button>
          ))}
        </div>
      )}
      <div className="vm-library__toolbar">
        <div className="vm-library__search">
          <Icon name="search" size={18} />
          <input
            className="vm-input"
            aria-label={t('libraryPage.search')}
            placeholder={t('libraryPage.search')}
            value={filter.text ?? ''}
            maxLength={300}
            onChange={(event) => patch({ text: event.target.value })}
          />
        </div>
        <label>
          {t('libraryBrowse.size')}{' '}
          <input
            type="range"
            min={100}
            max={230}
            value={cardSize}
            onChange={(event) => setCardSize(Number(event.target.value))}
          />
        </label>
        <Tooltip content={t('tooltips.library.reindex')} placement="bottom">
          <Button
            size="sm"
            onClick={() => {
              void run({
                title: text('libraryPage.index'),
                category: 'library',
                run: api.libraryIndex,
              }).result.then(
                (count) => {
                  setIndexed(count);
                  refresh();
                },
                () => undefined,
              );
            }}
          >
            {t('libraryPage.index')}
          </Button>
        </Tooltip>
        {model ? (
          <Tooltip content={t('libraryPage.modelReady')} placement="bottom" align="end">
            <span className="vm-library__model-ready" role="status" tabIndex={0}>
              <Icon name="checkCircle" size={19} />
              <span className="vm-visually-hidden">{t('libraryPage.modelReady')}</span>
            </span>
          </Tooltip>
        ) : (
          <Tooltip content={t('tooltips.library.semanticModel')} placement="bottom" align="end">
            <Button
              size="sm"
              onClick={() => {
                void run({
                  title: text('libraryPage.download'),
                  background: true,
                  category: 'library',
                  run: api.libraryDownloadModel,
                }).result.then(
                  () => {
                    setModel(true);
                    refresh();
                  },
                  () => undefined,
                );
              }}
            >
              {t('libraryPage.download')}
            </Button>
          </Tooltip>
        )}
      </div>
      <div className="vm-library__chips">
        <select
          aria-label={t('libraryBrowse.sort')}
          value={filter.sort ?? 'relevance'}
          onChange={(e) => patch({ sort: e.target.value as LibraryQuery['sort'] })}
        >
          {(['relevance', 'newest', 'name', 'duration', 'recent'] as const).map((key) => (
            <option key={key} value={key}>
              {t(`libraryBrowse.${key}`)}
            </option>
          ))}
        </select>
        <select
          aria-label={t('libraryImport.source')}
          value={filter.source ?? ''}
          onChange={(e) => patch({ source: e.target.value || undefined })}
        >
          <option value="">{t('libraryImport.source')}</option>
          {overview.sources.map((source) => (
            <option key={source}>{source}</option>
          ))}
        </select>
        <select
          aria-label={t('libraryBrowse.status')}
          value={filter.review ?? ''}
          onChange={(e) =>
            patch({ review: (e.target.value || undefined) as LibraryQuery['review'] })
          }
        >
          <option value="">{t('libraryBrowse.status')}</option>
          {(['pending', 'approved', 'rejected'] as const).map((key) => (
            <option key={key} value={key}>
              {t(`libraryPage.review.${key}`)}
            </option>
          ))}
        </select>
        <select
          aria-label={t('libraryBrowse.duration')}
          value={filter.duration ?? ''}
          onChange={(e) =>
            patch({ duration: (e.target.value || undefined) as LibraryQuery['duration'] })
          }
        >
          <option value="">{t('libraryBrowse.duration')}</option>
          {(['short', 'medium', 'long'] as const).map((key) => (
            <option key={key} value={key}>
              {t(`libraryBrowse.${key}`)}
            </option>
          ))}
        </select>
        <select
          aria-label={t('libraryBrowse.tempo')}
          value={filter.tempo ?? ''}
          onChange={(e) => patch({ tempo: (e.target.value || undefined) as LibraryQuery['tempo'] })}
        >
          <option value="">{t('libraryBrowse.tempo')}</option>
          {(['slow', 'fast'] as const).map((key) => (
            <option key={key} value={key}>
              {t(`libraryBrowse.${key}`)}
            </option>
          ))}
        </select>
        <select
          aria-label={t('libraryBrowse.mood')}
          value={filter.mood ?? ''}
          onChange={(e) => patch({ mood: e.target.value || undefined })}
        >
          <option value="">{t('libraryBrowse.mood')}</option>
          {overview.moods.map((mood) => (
            <option key={mood}>{mood}</option>
          ))}
        </select>
        <select
          aria-label={t('libraryBrowse.color')}
          value={filter.color ?? ''}
          onChange={(e) => patch({ color: e.target.value || undefined })}
        >
          <option value="">{t('libraryBrowse.color')}</option>
          {overview.colors.map((color) => (
            <option key={color} value={color}>
              {color}
            </option>
          ))}
        </select>
        <select
          aria-label={t('libraryBrowse.collection')}
          value={filter.collection ?? ''}
          onChange={(e) => patch({ collection: e.target.value || undefined })}
        >
          <option value="">{t('libraryBrowse.collection')}</option>
          {overview.collections.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>
      <div hidden={tab !== 'pending'}>
        <ImportReview api={api} categories={categories} onChange={refresh} />
      </div>
      {indexed !== undefined && <p role="status">{t('libraryPage.indexed', { count: indexed })}</p>}
      {failed && <p role="alert">{t('libraryPage.failed')}</p>}
      <div className="vm-library__layout" data-detail-open={Boolean(detail)}>
        <aside className="vm-library__panel">
          <h2>{t('libraryPage.category')}</h2>
          <button
            type="button"
            className="vm-library__category"
            aria-pressed={!categoryId}
            onClick={() => setCategoryId(undefined)}
          >
            {t('libraryPage.all')}
          </button>
          {tree(null)}
          <div className="vm-settings__actions">
            <Button
              size="sm"
              disabled={!current}
              onClick={() => current && setEdit({ parentId: current.id, slug: '', vi: '', en: '' })}
            >
              {t('libraryPage.add')}
            </Button>
            <Button
              size="sm"
              disabled={!current?.parentId}
              onClick={() =>
                current?.parentId && setEdit({ ...current, parentId: current.parentId })
              }
            >
              {t('libraryPage.edit')}
            </Button>
          </div>
          {edit && (
            <div className="vm-library__form">
              <label>
                {t('libraryPage.parent')}
                <select
                  className="vm-input"
                  value={edit.parentId}
                  onChange={(e) => setEdit({ ...edit, parentId: Number(e.target.value) })}
                >
                  {categories
                    .filter(
                      (item) =>
                        item.root === categories.find(({ id }) => id === edit.parentId)?.root &&
                        item.id !== edit.id &&
                        (!edit.id || !item.path.startsWith((current?.path ?? '') + '/')),
                    )
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item[locale]}
                      </option>
                    ))}
                </select>
              </label>
              {(['slug', 'vi', 'en'] as const).map((key) => (
                <Input
                  key={key}
                  label={t(`libraryPage.${key}`)}
                  value={edit[key]}
                  onChange={(e) => setEdit({ ...edit, [key]: e.target.value })}
                />
              ))}
              <Button
                size="sm"
                disabled={!categoryEdit.safeParse(edit).success}
                onClick={() => {
                  void run({
                    title: text('libraryPage.save'),
                    category: 'library',
                    run: () => api.libraryEditCategory(edit),
                  }).result.then(
                    () => {
                      setEdit(null);
                      refresh();
                    },
                    () => undefined,
                  );
                }}
              >
                {t('libraryPage.save')}
              </Button>
              <Button size="sm" onClick={() => setEdit(null)}>
                {t('libraryPage.cancel')}
              </Button>
            </div>
          )}
        </aside>
        <section aria-label={t('libraryBrowse.results')} className="vm-library__results">
          <div className="vm-library__result-bar">
            <span>{t('libraryBrowse.count', { count: total })}</span>
            <Input
              label={t('libraryPage.label')}
              value={filter.labels?.[0] ?? ''}
              maxLength={80}
              onChange={(e) => patch({ labels: e.target.value.trim() ? [e.target.value] : [] })}
            />
          </div>
          {selected.length > 0 && (
            <div className="vm-library__bulk">
              <span>{t('libraryBrowse.selected', { count: selected.length })}</span>
              <Input
                label={t('libraryBrowse.tags')}
                value={bulkTags}
                onChange={(e) => setBulkTags(e.target.value)}
              />
              <Button
                size="sm"
                disabled={!tags().length}
                onClick={() =>
                  change({ ids: selected, tags: tags() }, () => {
                    setBulkTags('');
                    refresh();
                  })
                }
              >
                {t('libraryBrowse.addTags')}
              </Button>
              <select
                aria-label={t('libraryBrowse.move')}
                value={bulkCategory}
                onChange={(e) => setBulkCategory(e.target.value)}
              >
                <option value="">{t('libraryBrowse.move')}</option>
                {categories
                  .filter(({ root }) => compatible.every((value) => value === root))
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item[locale]}
                    </option>
                  ))}
              </select>
              <Button
                size="sm"
                disabled={!bulkCategory}
                onClick={() =>
                  change({ ids: selected, categoryId: Number(bulkCategory) }, () => {
                    setSelected([]);
                    refresh();
                  })
                }
              >
                {t('libraryBrowse.move')}
              </Button>
              <Button
                size="sm"
                variant={tab === 'trash' ? 'secondary' : 'danger'}
                onClick={() =>
                  change({ ids: selected, trash: tab !== 'trash' }, () => {
                    setSelected([]);
                    setDetail(undefined);
                    refresh();
                  })
                }
              >
                {t(tab === 'trash' ? 'libraryBrowse.restore' : 'libraryBrowse.toTrash')}
              </Button>
            </div>
          )}
          <div
            ref={scroll}
            className="vm-library__virtual"
            data-testid="library-scroll"
            onScroll={(e) => setTop(e.currentTarget.scrollTop)}
          >
            {validBatch && total === 0 && <p>{t('libraryPage.empty')}</p>}
            <div
              className="vm-library__spacer"
              style={{ height: Math.ceil(total / columns) * rowHeight }}
            >
              {visible.map(
                ({ index, asset }) =>
                  asset && (
                    <article
                      key={asset.id}
                      className="vm-library__asset vm-library__tile"
                      data-testid="library-tile"
                      draggable={tab !== 'trash'}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'copy';
                        event.dataTransfer.setData(
                          LIBRARY_ASSET_MIME,
                          JSON.stringify({ id: asset.id, kind: asset.kind }),
                        );
                      }}
                      style={{
                        top: Math.floor(index / columns) * rowHeight,
                        left: `calc(${index % columns} * (100% + 8px) / ${columns})`,
                        width: `calc((100% + 8px) / ${columns} - 8px)`,
                      }}
                    >
                      <button
                        type="button"
                        className="vm-library__tile-open"
                        aria-label={asset.name}
                        aria-pressed={detail?.id === asset.id}
                        onClick={() => show(asset)}
                        onKeyDown={(event) => onSpace(event, asset)}
                        onMouseEnter={() => {
                          if (isImportAudio(asset.kind) && playing !== asset.id) listen(asset);
                        }}
                        onMouseLeave={() => {
                          if (isImportAudio(asset.kind)) stop();
                        }}
                      >
                        <div className="vm-library__image">
                          {thumbs[asset.id] && (
                            <img src={`data:image/png;base64,${thumbs[asset.id]}`} alt="" />
                          )}
                        </div>
                        <strong title={asset.name}>{asset.name}</strong>
                      </button>
                      <input
                        type="checkbox"
                        aria-label={t('libraryBrowse.select', { name: asset.name })}
                        checked={selected.includes(asset.id)}
                        onChange={(e) =>
                          setSelected((old) =>
                            e.target.checked
                              ? [...old, asset.id].slice(0, 500)
                              : old.filter((id) => id !== asset.id),
                          )
                        }
                      />
                    </article>
                  ),
              )}
            </div>
          </div>
        </section>
        {detail && (
          <aside
            className="vm-library__panel vm-library__detail"
            aria-label={t('libraryBrowse.detail')}
          >
            <header className="vm-library__detail-header">
              <h2>{t('libraryBrowse.detail')}</h2>
              <Button
                size="sm"
                variant="ghost"
                icon={<Icon name="close" size={16} />}
                aria-label={t('libraryBrowse.closeDetail')}
                onClick={() => {
                  stop();
                  setDetail(undefined);
                  scroll.current
                    ?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
                    ?.focus({ preventScroll: true });
                }}
              />
            </header>
            <div className="vm-library__image" data-breathing={breathing}>
              {thumbs[detail.id] && (
                <img ref={previewImage} src={`data:image/png;base64,${thumbs[detail.id]}`} alt="" />
              )}
            </div>
            <h3>{detail.name}</h3>
            {isImportAudio(detail.kind) ? (
              <Button size="sm" onClick={() => listen(detail)}>
                {t(playing === detail.id ? 'libraryBrowse.stop' : 'libraryPage.listen')}
              </Button>
            ) : (
              <Button size="sm" aria-pressed={breathing} onClick={() => setBreathing(!breathing)}>
                {t('libraryBrowse.breathe')}
              </Button>
            )}
            {detail.review === 'pending' && tab !== 'trash' && (
              <Button
                size="sm"
                onClick={() => {
                  void api.libraryReview(detail.id, 'approved').then(
                    () => {
                      setDetail({ ...detail, review: 'approved' });
                      refresh();
                    },
                    () => setFailed(true),
                  );
                }}
              >
                {t('libraryPage.approve')}
              </Button>
            )}
            <div className="vm-library__chips">
              {[...detail.labels.vi, ...detail.labels.en].map((tag, i) => (
                <Button key={i} size="sm" variant="ghost" onClick={() => patch({ labels: [tag] })}>
                  {tag}
                </Button>
              ))}
            </div>
            {(['vi', 'en'] as const).map((key) => (
              <Input
                key={key}
                label={t(`libraryImport.tags-${key}`)}
                value={detailTags[key]}
                onChange={(e) => setDetailTags({ ...detailTags, [key]: e.target.value })}
              />
            ))}
            <Input
              label={t('libraryImport.license')}
              value={license}
              maxLength={300}
              onChange={(e) => setLicense(e.target.value)}
            />
            <Button
              size="sm"
              onClick={() =>
                change({ ids: [detail.id], labels: editedLabels, license }, () => {
                  setDetail({ ...detail, license, labels: editedLabels });
                  refresh();
                })
              }
            >
              {t('libraryBrowse.save')}
            </Button>
            <Input
              label={t('libraryBrowse.collection')}
              value={collection}
              maxLength={80}
              onChange={(e) => setCollection(e.target.value)}
            />
            <Button
              size="sm"
              disabled={!collection.trim()}
              onClick={() =>
                change({ ids: [detail.id], collection }, () => {
                  setCollection('');
                  refresh();
                })
              }
            >
              {t('libraryBrowse.addCollection')}
            </Button>
            {filter.collection && (
              <Button
                size="sm"
                onClick={() =>
                  change(
                    {
                      ids: [detail.id],
                      collection: filter.collection,
                      removeFromCollection: true,
                    },
                    () => {
                      setDetail(undefined);
                      refresh();
                    },
                  )
                }
              >
                {t('libraryBrowse.removeCollection')}
              </Button>
            )}
            <h3>{t('libraryBrowse.projects')}</h3>
            {projects.length ? (
              <ul>
                {projects.map((title) => (
                  <li key={title}>{title}</li>
                ))}
              </ul>
            ) : (
              <p>{t('libraryBrowse.noProjects')}</p>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
