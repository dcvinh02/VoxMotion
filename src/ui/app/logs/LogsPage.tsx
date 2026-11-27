import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  LOG_CATEGORIES,
  LOG_LEVELS,
  type LogCategory,
  type LogEvent,
  type LogLevel,
  type LogQuery,
} from '@logging/events';
import { AppError, isErrorKind } from '@core/errors';
import type { LogExportFormat, VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { cx } from '../../components/cx';
import { Dialog } from '../../components/Dialog';
import { Icon } from '../../components/Icon';
import { Input } from '../../components/Input';
import { Menu } from '../../components/Menu';
import { ConfirmDialog } from '../../feedback/ConfirmDialog';
import { formatElapsed } from '../../feedback/formatDuration';
import { toFriendlyError } from '../../feedback/friendlyError';
import { HelpButton } from '../../feedback/HelpButton';
import { useNotices } from '../../feedback/NoticeCenter';
import { useAppServices } from '../../feedback/services';
import './LogsPage.css';

const PAGE = 200;
const RANGES = {
  hour: 3_600_000,
  day: 86_400_000,
  week: 7 * 86_400_000,
  month: 30 * 86_400_000,
  all: 0,
} as const;
type RangeId = keyof typeof RANGES;
const CLEAR_DAYS = { week: 7, month: 30, all: 0 } as const;
type ClearId = keyof typeof CLEAR_DAYS;

/** Project filter: undefined = all, null = events without a project. */
type ProjectFilter = string | null | undefined;
const ALL = '__all__';
const NONE = '__none__';

function toggle<T>(set: ReadonlySet<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

export function LogsPage({ api }: { api: VoxMotionApi }) {
  const { t, i18n } = useTranslation();
  const notices = useNotices();
  const { copyText } = useAppServices();
  const [levels, setLevels] = useState<ReadonlySet<LogLevel>>(new Set());
  const [categories, setCategories] = useState<ReadonlySet<LogCategory>>(new Set());
  const [project, setProject] = useState<ProjectFilter>(undefined);
  const [range, setRange] = useState<RangeId>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [events, setEvents] = useState<LogEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [projects, setProjects] = useState<string[]>([]);
  const [selected, setSelected] = useState<LogEvent | null>(null);
  const [clearChoice, setClearChoice] = useState<ClearId | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const filters = useMemo(
    () => ({
      levels: [...levels],
      categories: [...categories],
      projectId: project,
      search: debouncedSearch || undefined,
    }),
    [levels, categories, project, debouncedSearch],
  );

  /** The full query; the time range is measured from the moment it is called. */
  const buildQuery = useCallback(
    (): LogQuery => ({
      ...filters,
      from: RANGES[range] ? new Date(Date.now() - RANGES[range]).toISOString() : undefined,
    }),
    [filters, range],
  );

  useEffect(() => {
    let alive = true;
    void api.queryLogs({ ...buildQuery(), limit, offset: 0 }).then((page) => {
      if (!alive) return;
      setEvents(page.events);
      setTotal(page.total);
    });
    void api.logProjects().then((list) => alive && setProjects(list));
    return () => {
      alive = false;
    };
  }, [api, buildQuery, limit, version]);

  // New events arrive while the tab is open.
  useEffect(() => api.onLogsChanged(() => setVersion((v) => v + 1)), [api]);

  const timeFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'medium' }),
    [i18n.language],
  );
  const costFormat = useMemo(
    () =>
      new Intl.NumberFormat(i18n.language, {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 4,
      }),
    [i18n.language],
  );
  const duration = useCallback(
    (ms: number | null) =>
      ms === null
        ? ''
        : ms < 1000
          ? t('logs.ms', { value: Math.round(ms) })
          : formatElapsed(ms, i18n.language),
    [t, i18n.language],
  );

  const filtersActive =
    levels.size > 0 ||
    categories.size > 0 ||
    project !== undefined ||
    range !== 'all' ||
    search !== '';

  const resetFilters = () => {
    setLevels(new Set());
    setCategories(new Set());
    setProject(undefined);
    setRange('all');
    setSearch('');
    setLimit(PAGE);
  };

  const exportLogs = async (format: LogExportFormat) => {
    const result = await api.exportLogs(buildQuery(), format, {
      title: t('logs.exportTitle'),
      defaultName: 'voxmotion-log',
      filters: { jsonl: t('logs.exportFormats.jsonl'), txt: t('logs.exportFormats.txt') },
    });
    if (!result.ok) {
      const kind = isErrorKind(result.error.kind) ? result.error.kind : 'unknown';
      notices.show(toFriendlyError(new AppError(kind, result.error.message), t));
      return;
    }
    if (!result.value) return;
    const { path, count } = result.value;
    notices.show({
      level: 'success',
      title: t('logs.exported.title'),
      reason: t('logs.exported.reason', { count }),
      impact: t('logs.exported.impact'),
      actions: [
        {
          id: 'show',
          label: t('logs.exported.show'),
          primary: true,
          onClick: () => void api.showItemInFolder(path),
        },
        { id: 'close', label: t('logs.exported.close') },
      ],
    });
  };

  const clearLogs = async (choice: ClearId) => {
    setClearChoice(null);
    const days = CLEAR_DAYS[choice];
    const before = days ? new Date(Date.now() - days * 86_400_000).toISOString() : null;
    const count = await api.clearLogs(before);
    notices.show({
      level: 'success',
      title: t('logs.cleared.title'),
      reason: t('logs.cleared.reason', { count }),
      impact: t('logs.cleared.impact'),
      actions: [{ id: 'close', label: t('logs.cleared.close') }],
    });
    setVersion((v) => v + 1);
  };

  const projectLabel =
    project === undefined
      ? t('logs.allProjects')
      : project === null
        ? t('logs.noProject')
        : project;

  return (
    <div className="vm-page vm-logs" data-testid="page-logs">
      <header className="vm-logs__header">
        <div className="vm-page__header">
          <div className="vm-logs__title-row">
            <h1 className="vm-page__title">{t('logs.title')}</h1>
            <HelpButton topic="logs" />
          </div>
          <p className="vm-page__description">{t('logs.description')}</p>
        </div>
        <div className="vm-logs__actions">
          <Button
            variant="ghost"
            icon={<Icon name="refresh" size={18} />}
            aria-label={t('logs.refresh')}
            onClick={() => setVersion((v) => v + 1)}
          />
          <Menu
            data-testid="logs-export"
            label={t('logs.exportButton')}
            icon={<Icon name="download" size={18} />}
            align="end"
            items={[
              { id: 'jsonl', label: t('logs.exportFormats.jsonl') },
              { id: 'txt', label: t('logs.exportFormats.txt') },
            ]}
            onSelect={(id) => void exportLogs(id === 'txt' ? 'txt' : 'jsonl')}
          />
          <Menu
            data-testid="logs-clear"
            label={t('logs.clearButton')}
            icon={<Icon name="trash" size={18} />}
            align="end"
            items={[
              { id: 'week', label: t('logs.clearOptions.week') },
              { id: 'month', label: t('logs.clearOptions.month') },
              { id: 'all', label: t('logs.clearOptions.all'), danger: true },
            ]}
            onSelect={(id) => setClearChoice(id as ClearId)}
          />
        </div>
      </header>

      <section className="vm-logs__filters" aria-label={t('logs.search')}>
        <Input
          className="vm-logs__search"
          label={t('logs.search')}
          placeholder={t('logs.searchPlaceholder')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          data-testid="logs-search"
          type="search"
        />
        <div className="vm-logs__group" role="group" aria-label={t('logs.levelsLabel')}>
          <span className="vm-eyebrow">{t('logs.levelsLabel')}</span>
          <div className="vm-logs__chips">
            {LOG_LEVELS.map((level) => (
              <button
                key={level}
                type="button"
                className={cx('vm-chip-toggle', `vm-level--${level}`)}
                aria-pressed={levels.has(level)}
                onClick={() => setLevels((s) => toggle(s, level))}
                data-testid={`filter-level-${level}`}
              >
                <span className="vm-chip-toggle__dot" />
                {t(`logs.levels.${level}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="vm-logs__group" role="group" aria-label={t('logs.categoriesLabel')}>
          <span className="vm-eyebrow">{t('logs.categoriesLabel')}</span>
          <div className="vm-logs__chips">
            {LOG_CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                className="vm-chip-toggle"
                aria-pressed={categories.has(category)}
                onClick={() => setCategories((s) => toggle(s, category))}
                data-testid={`filter-category-${category}`}
              >
                {t(`logs.categories.${category}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="vm-logs__group">
          <span className="vm-eyebrow">{t('logs.projectLabel')}</span>
          <Menu
            data-testid="filter-project"
            label={projectLabel}
            selectedId={project === undefined ? ALL : project === null ? NONE : project}
            items={[
              { id: ALL, label: t('logs.allProjects') },
              { id: NONE, label: t('logs.noProject') },
              ...projects.map((p) => ({ id: p, label: p })),
            ]}
            onSelect={(id) => setProject(id === ALL ? undefined : id === NONE ? null : id)}
          />
        </div>
        <div className="vm-logs__group">
          <span className="vm-eyebrow">{t('logs.timeLabel')}</span>
          <Menu
            data-testid="filter-time"
            label={t(`logs.ranges.${range}`)}
            selectedId={range}
            items={(Object.keys(RANGES) as RangeId[]).map((id) => ({
              id,
              label: t(`logs.ranges.${id}`),
            }))}
            onSelect={(id) => setRange(id as RangeId)}
          />
        </div>
        {filtersActive ? (
          <Button variant="ghost" size="sm" onClick={resetFilters} className="vm-logs__reset">
            {t('logs.resetFilters')}
          </Button>
        ) : null}
      </section>

      <p className="vm-logs__count" data-testid="logs-count">
        {t('logs.shown', { shown: events.length, total })}
      </p>

      {events.length === 0 ? (
        <div className="vm-logs__empty">{t('logs.empty')}</div>
      ) : (
        <div className="vm-logs__table-wrap">
          <table className="vm-logs__table" data-testid="logs-table">
            <thead>
              <tr>
                <th>{t('logs.columns.time')}</th>
                <th>{t('logs.columns.level')}</th>
                <th>{t('logs.columns.category')}</th>
                <th>{t('logs.columns.project')}</th>
                <th className="vm-logs__message-col">{t('logs.columns.message')}</th>
                <th>{t('logs.columns.duration')}</th>
                <th>{t('logs.columns.cost')}</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr
                  key={event.id}
                  tabIndex={0}
                  className="vm-logs__row"
                  data-level={event.level}
                  data-category={event.category}
                  onClick={() => setSelected(event)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected(event);
                    }
                  }}
                >
                  <td className="vm-mono vm-logs__time">
                    {timeFormat.format(new Date(event.time))}
                  </td>
                  <td>
                    <span className={cx('vm-level-badge', `vm-level--${event.level}`)}>
                      {t(`logs.levels.${event.level}`)}
                    </span>
                  </td>
                  <td>{t(`logs.categories.${event.category}`)}</td>
                  <td className="vm-logs__muted">{event.projectId ?? ''}</td>
                  <td className="vm-logs__message">{event.message}</td>
                  <td className="vm-mono vm-logs__muted">{duration(event.durationMs)}</td>
                  <td className="vm-mono vm-logs__muted">
                    {event.costUsd === null ? '' : costFormat.format(event.costUsd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {events.length < total ? (
            <Button className="vm-logs__more" onClick={() => setLimit((l) => l + PAGE)}>
              {t('logs.loadMore')}
            </Button>
          ) : null}
        </div>
      )}

      <Dialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={t('logs.details.title')}
        footer={
          <Button
            icon={<Icon name="copy" size={16} />}
            onClick={() => selected && void copyText(JSON.stringify(selected, null, 2))}
          >
            {t('logs.details.copy')}
          </Button>
        }
      >
        {selected ? (
          <div className="vm-logs__details" data-testid="log-details">
            <p className="vm-logs__details-message">{selected.message}</p>
            <dl>
              <dt>{t('logs.columns.time')}</dt>
              <dd className="vm-mono">{selected.time}</dd>
              <dt>{t('logs.columns.level')}</dt>
              <dd>{t(`logs.levels.${selected.level}`)}</dd>
              <dt>{t('logs.columns.category')}</dt>
              <dd>{t(`logs.categories.${selected.category}`)}</dd>
              <dt>{t('logs.columns.project')}</dt>
              <dd>{selected.projectId ?? t('logs.noProject')}</dd>
              <dt>{t('logs.columns.duration')}</dt>
              <dd>{duration(selected.durationMs) || t('logs.details.none')}</dd>
              <dt>{t('logs.columns.cost')}</dt>
              <dd>
                {selected.costUsd === null
                  ? t('logs.details.none')
                  : costFormat.format(selected.costUsd)}
              </dd>
            </dl>
            <p className="vm-eyebrow">{t('logs.details.data')}</p>
            <pre className="vm-mono">
              {selected.data === null
                ? t('logs.details.none')
                : JSON.stringify(selected.data, null, 2)}
            </pre>
          </div>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={clearChoice !== null}
        title={t('logs.clearConfirm.title')}
        consequence={
          clearChoice === 'all' || clearChoice === null
            ? t('logs.clearConfirm.all')
            : t('logs.clearConfirm.older', { days: CLEAR_DAYS[clearChoice] })
        }
        confirmLabel={t('logs.clearConfirm.action')}
        reversible={false}
        onConfirm={() => clearChoice && void clearLogs(clearChoice)}
        onCancel={() => setClearChoice(null)}
      />
    </div>
  );
}
