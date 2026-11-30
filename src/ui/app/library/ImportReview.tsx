import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LIBRARY_KINDS, type LibraryCategory } from '@core/library';
import {
  categoryRoot,
  IMPORT_AUDIO_KINDS,
  isImportAudio,
  importEdit,
  type ImportDecision,
  type ImportEdit,
  type ImportItem,
  type ImportRequest,
  type ImportResult,
} from '@core/libraryImport';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Input } from '../../components/Input';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { text } from '../../feedback/types';

const PAGE = 24;
type ImportTitle = `libraryImport.${ImportRequest['type']}`;
type Draft = {
  edit: ImportEdit;
  action?: ImportDecision['action'];
  tags?: Partial<Record<'vi' | 'en', string>>;
};

export function ImportReview({
  api,
  categories,
  onChange,
  onStaged,
  onApproved,
}: {
  api: VoxMotionApi;
  categories: LibraryCategory[];
  onChange: () => void;
  onApproved?: (ids: readonly number[]) => void;
  onStaged?: (pending: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'vi';
  const run = useRunTask();
  const [items, setItems] = useState<ImportItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [group, setGroup] = useState('');
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<ImportResult>();
  const [taskId, setTaskId] = useState<string>();
  const busy = useTask(taskId)?.status === 'running';
  const [failed, setFailed] = useState(false);
  const [removeBackground, setRemoveBackground] = useState(false);
  const [mockAi, setMockAi] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [audio, setAudio] = useState<{ id: string; url: string }>();
  const reload = useCallback(async () => {
    try {
      setItems(await api.importList());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);
  useEffect(() => {
    void Promise.resolve().then(reload);
  }, [reload]);
  useEffect(
    () => () => {
      if (audio) URL.revokeObjectURL(audio.url);
    },
    [audio],
  );

  const groups = [...new Set(items.map(({ edit }) => edit.kind))];
  const grouped = items.filter(({ edit }) => !group || edit.kind === group);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(grouped.length / PAGE) - 1));
  useEffect(() => {
    let active = true;
    const visible = items
      .filter(({ edit }) => !group || edit.kind === group)
      .slice(currentPage * PAGE, (currentPage + 1) * PAGE);
    void Promise.all(
      visible.map(async ({ id }) => {
        const png = await api.importPreview(id, false).catch(() => '');
        if (active && png) setThumbs((old) => ({ ...old, [id]: png }));
      }),
    );
    return () => {
      active = false;
    };
  }, [api, items, group, currentPage]);

  const draft = (item: ImportItem): Draft => {
    const current = drafts[item.id] ?? { edit: item.edit, action: 'approve' };
    return item.duplicate && current.action === 'approve'
      ? { ...current, action: undefined }
      : current;
  };
  const patch = (item: ImportItem, edit: Partial<ImportEdit>) =>
    setDrafts({ ...drafts, [item.id]: { ...draft(item), edit: { ...draft(item).edit, ...edit } } });
  const submit = (request: ImportRequest | File[], title: ImportTitle) => {
    if (busy) return;
    setAudio(undefined);
    const id = crypto.randomUUID();
    const task = run({
      title: text(title),
      category: 'library',
      run: async ({ signal, report }) => {
        const cancel = () => void api.importCancel(id);
        const stop = api.onImportProgress((progress) => {
          if (progress.id !== id) return;
          report({
            progress: progress.total ? progress.done / progress.total : null,
            step: text('libraryImport.progress', { count: progress.done }),
          });
        });
        signal.addEventListener('abort', cancel, { once: true });
        try {
          signal.throwIfAborted();
          return await (Array.isArray(request)
            ? api.importDrop(id, request, { removeBackground, mockAi })
            : api.importRun(id, request, { removeBackground, mockAi }));
        } finally {
          stop();
          signal.removeEventListener('abort', cancel);
        }
      },
    });
    setTaskId(task.id);
    void task.result
      .then(
        (data) => {
          setResult(data);
          if (data.count) onStaged?.(Array.isArray(request) || request.type !== 'approve');
          if (!Array.isArray(request) && request.type === 'approve') {
            if (data.assetIds?.length) onApproved?.(data.assetIds);
            const ids = new Set(request.decisions.map(({ id }) => id));
            setDrafts((old) =>
              Object.fromEntries(Object.entries(old).filter(([id]) => !ids.has(id))),
            );
            setThumbs((old) =>
              Object.fromEntries(Object.entries(old).filter(([id]) => !ids.has(id))),
            );
            setSelected(new Set());
          }
        },
        () => undefined,
      )
      .finally(async () => {
        await reload();
        onChange();
      });
  };

  const marked = items.filter(({ id }) => selected.has(id));
  const canApprove =
    marked.length > 0 &&
    marked.every((item) => {
      const { edit, action } = draft(item);
      return action && (action === 'skip' || importEdit.safeParse(edit).success);
    });
  const approve = () => {
    if (canApprove)
      submit(
        {
          type: 'approve',
          decisions: marked.map((item) => ({
            id: item.id,
            edit: draft(item).edit,
            action: draft(item).action!,
          })),
        },
        'libraryImport.approve',
      );
  };
  const selectGroup = () => setSelected(new Set(grouped.map(({ id }) => id)));
  const applyGroup = (item: ImportItem) => {
    const {
      edit: { kind, categoryId, labels, license, source },
      tags,
    } = draft(item);
    setDrafts({
      ...drafts,
      ...Object.fromEntries(
        items
          .filter((entry) => entry.edit.kind === item.edit.kind)
          .map((entry) => [
            entry.id,
            {
              ...draft(entry),
              tags,
              edit: { ...draft(entry).edit, kind, categoryId, labels, license, source },
            },
          ]),
      ),
    });
  };
  const previewAudio = (id: string) => {
    const task = run({
      title: text('libraryPage.listen'),
      category: 'library',
      run: () => api.importPreview(id, true),
    });
    void task.result.then(
      (data) => {
        const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
        setAudio({ id, url: URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })) });
      },
      () => undefined,
    );
  };

  return (
    <section
      className="vm-library-import"
      aria-label={t('libraryImport.title')}
      onKeyDown={(event) => {
        if (!(event.ctrlKey || event.metaKey)) return;
        if (
          event.key.toLowerCase() === 'a' &&
          !(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)
        ) {
          event.preventDefault();
          selectGroup();
        }
        if (event.key === 'Enter' && canApprove && !busy) {
          event.preventDefault();
          approve();
        }
      }}
    >
      <div
        className="vm-library-import__drop"
        data-dragging={dragging}
        onDragOver={(event) => {
          event.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const files = Array.from(event.dataTransfer.files);
          if (!busy && files.length) submit(files, 'libraryImport.files');
        }}
      >
        <div className="vm-settings__actions">
          <label>
            <input
              type="checkbox"
              checked={removeBackground}
              onChange={(event) => setRemoveBackground(event.target.checked)}
            />{' '}
            {t('libraryImport.removeBackground')}
          </label>
          <label>
            <input
              type="checkbox"
              checked={mockAi}
              disabled={!import.meta.env.DEV}
              onChange={(event) => setMockAi(event.target.checked)}
            />{' '}
            {t('libraryImport.useAi')}
          </label>
        </div>
        {mockAi && <p role="status">{t('libraryImport.mockQuote')}</p>}
        <p>{t('libraryImport.drop')}</p>
        <div className="vm-settings__actions">
          {(['files', 'folder', 'package-in', 'package-out', 'models'] as const).map((type) => (
            <Button
              key={type}
              disabled={busy}
              onClick={() => submit({ type }, `libraryImport.${type}`)}
            >
              {t(`libraryImport.${type}`)}
            </Button>
          ))}
        </div>
      </div>
      {result && <p role="status">{t('libraryImport.result', { count: result.count })}</p>}
      {!!result?.issues.length && (
        <details open>
          <summary>{t('libraryImport.issues', { count: result.issues.length })}</summary>
          <ul className="vm-library-import__issues">
            {result.issues.map(({ path, reason }, index) => (
              <li key={index}>
                {path} · {t(`libraryImport.${reason}`)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {failed && <p role="alert">{t('libraryPage.failed')}</p>}
      {!!items.length && (
        <>
          <h2>{t('libraryImport.title')}</h2>
          <div className="vm-settings__actions">
            <select
              aria-label={t('libraryImport.kind')}
              className="vm-input"
              value={group}
              onChange={(event) => {
                setGroup(event.target.value);
                setPage(0);
              }}
            >
              <option value="">{t('libraryPage.all')}</option>
              {groups.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`libraryImport.kinds.${kind}`)}
                </option>
              ))}
            </select>
            <Button disabled={busy} onClick={selectGroup}>
              {t('libraryImport.select')}
            </Button>
            <Button disabled={!selected.size || busy} onClick={() => setSelected(new Set())}>
              {t('libraryImport.clear')}
            </Button>
            <Button variant="primary" disabled={!canApprove || busy} onClick={approve}>
              {t('libraryImport.selected', { count: marked.length })}
            </Button>
          </div>
          <ul className="vm-library__grid vm-library-import__grid">
            {grouped.slice(currentPage * PAGE, (currentPage + 1) * PAGE).map((item) => {
              const { edit, action, tags } = draft(item);
              const choices = categories.filter(({ root }) => root === categoryRoot(edit.kind));
              const root = choices.find(({ parentId }) => parentId === null);
              const active = choices.find(({ id }) => id === edit.categoryId);
              const section =
                active &&
                choices.find(
                  ({ parentId, path }) =>
                    parentId === root?.id &&
                    (active.path === path || active.path.startsWith(path + '/')),
                );
              const category = section ?? root;
              const kinds: ImportEdit['kind'][] = isImportAudio(item.edit.kind)
                ? [...IMPORT_AUDIO_KINDS]
                : ['image', 'svg'].includes(item.edit.kind)
                  ? [item.edit.kind, 'map']
                  : [item.edit.kind];
              return (
                <li key={item.id} className="vm-library__asset">
                  <div className="vm-library__image">
                    {thumbs[item.id] && (
                      <img src={'data:image/png;base64,' + thumbs[item.id]} alt="" />
                    )}
                  </div>
                  <label className="vm-library-import__choice">
                    <input
                      type="checkbox"
                      checked={selected.has(item.id)}
                      disabled={busy}
                      onChange={(event) => {
                        const next = new Set(selected);
                        if (event.target.checked) next.add(item.id);
                        else next.delete(item.id);
                        setSelected(next);
                      }}
                    />
                    <strong title={item.original}>{item.original}</strong>
                  </label>
                  <small>
                    {t('libraryImport.confidence', { count: Math.round(item.confidence * 100) })}
                  </small>
                  {item.duplicate && (
                    <label className="vm-field">
                      <span>{t('libraryImport.duplicate', { name: item.duplicate })}</span>
                      <select
                        className="vm-input"
                        value={action ?? ''}
                        onChange={(event) => {
                          const choice = event.target.value;
                          setDrafts({
                            ...drafts,
                            [item.id]: {
                              ...draft(item),
                              edit,
                              action: choice === 'keep' || choice === 'skip' ? choice : undefined,
                            },
                          });
                        }}
                      >
                        <option value="">{t('libraryImport.decide')}</option>
                        <option value="keep">{t('libraryImport.keep')}</option>
                        <option value="skip">{t('libraryImport.skip')}</option>
                      </select>
                    </label>
                  )}
                  {action !== 'skip' && (
                    <>
                      <Input
                        label={t('libraryImport.name')}
                        value={edit.name}
                        maxLength={200}
                        onChange={(event) => patch(item, { name: event.target.value })}
                      />
                      <label className="vm-field">
                        <span>{t('libraryImport.kind')}</span>
                        <select
                          className="vm-input"
                          value={edit.kind}
                          onChange={(event) => {
                            const kind = LIBRARY_KINDS.find(
                              (value) => value === event.target.value,
                            )!;
                            const next = categories.find(({ root }) => root === categoryRoot(kind));
                            if (next) patch(item, { kind, categoryId: next.id });
                          }}
                        >
                          {kinds.map((kind) => (
                            <option key={kind} value={kind}>
                              {t(`libraryImport.kinds.${kind}`)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="vm-field">
                        <span>{t('libraryPage.category')}</span>
                        <select
                          className="vm-input"
                          value={category?.id ?? edit.categoryId}
                          onChange={(event) =>
                            patch(item, { categoryId: Number(event.target.value) })
                          }
                        >
                          {choices
                            .filter(({ parentId }) => parentId === null || parentId === root?.id)
                            .map((entry) => (
                              <option key={entry.id} value={entry.id}>
                                {entry[locale]}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label className="vm-field">
                        <span>{t('libraryImport.subcategory')}</span>
                        <select
                          className="vm-input"
                          value={edit.categoryId}
                          onChange={(event) =>
                            patch(item, { categoryId: Number(event.target.value) })
                          }
                        >
                          {category && (
                            <option value={category.id}>{t('libraryImport.none')}</option>
                          )}
                          {category &&
                            category !== root &&
                            choices
                              .filter(({ path }) => path.startsWith(category.path + '/'))
                              .map((entry) => (
                                <option key={entry.id} value={entry.id}>
                                  {entry.path.slice(category.path.length + 1).includes('/')
                                    ? entry.path.slice(category.path.length + 1)
                                    : entry[locale]}
                                </option>
                              ))}
                        </select>
                      </label>
                      {(['vi', 'en'] as const).map((language) => (
                        <Input
                          key={language}
                          label={t(`libraryImport.tags-${language}`)}
                          value={tags?.[language] ?? edit.labels[language].join(', ')}
                          onChange={(event) => {
                            const value = event.target.value;
                            setDrafts({
                              ...drafts,
                              [item.id]: {
                                ...draft(item),
                                tags: { ...tags, [language]: value },
                                edit: {
                                  ...edit,
                                  labels: {
                                    ...edit.labels,
                                    [language]: value
                                      .split(',')
                                      .map((tag) => tag.trim())
                                      .filter(Boolean),
                                  },
                                },
                              },
                            });
                          }}
                        />
                      ))}
                      <Input
                        label={t('libraryImport.license')}
                        value={edit.license}
                        maxLength={300}
                        onChange={(event) => patch(item, { license: event.target.value })}
                      />
                      <Input
                        label={t('libraryImport.source')}
                        value={edit.source}
                        maxLength={1000}
                        onChange={(event) => patch(item, { source: event.target.value })}
                      />
                      <Button size="sm" disabled={busy} onClick={() => applyGroup(item)}>
                        {t('libraryImport.apply')}
                      </Button>
                    </>
                  )}
                  {item.analysis?.maskAttempted && (
                    <small>
                      {t(
                        item.analysis.mask
                          ? 'libraryImport.maskReady'
                          : 'libraryImport.maskFallback',
                      )}
                    </small>
                  )}
                  {isImportAudio(item.edit.kind) && (
                    <Button size="sm" disabled={busy} onClick={() => previewAudio(item.id)}>
                      {t('libraryPage.listen')}
                    </Button>
                  )}
                  {audio?.id === item.id && <audio src={audio.url} controls autoPlay />}
                </li>
              );
            })}
          </ul>
          {(currentPage > 0 || grouped.length > PAGE) && (
            <div className="vm-settings__actions">
              <Button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>
                {t('libraryPage.previous')}
              </Button>
              <Button
                disabled={(currentPage + 1) * PAGE >= grouped.length}
                onClick={() => setPage(currentPage + 1)}
              >
                {t('libraryPage.next')}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
