import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  jobs,
  keyHelp,
  providerGroups,
  type AiError,
  type AiResult,
  type AiState,
  type CatalogItem,
  type ProviderConfig,
  type ProviderGroup,
  type Vendor,
} from '@core/ai';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { cx } from '../../components/cx';
import { Icon } from '../../components/Icon';
import { Input } from '../../components/Input';
import { SegmentedControl } from '../../components/SegmentedControl';
import { Select } from '../../components/Select';
import { Switch } from '../../components/Switch';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';
import { VendorBadge } from './VendorBadge';
import { JOB_ICONS, VENDOR_NAMES } from './vendors';
import './AiPage.css';

type Provider = AiState['providers'][number];

const blank = (group: ProviderGroup): ProviderConfig => ({
  id: '',
  name: '',
  vendor: providerGroups[group][0],
  endpoint: '',
  group,
});

export function providersIn(state: AiState | undefined, group: ProviderGroup): Provider[] {
  return (
    state?.providers.filter(
      (p) => (!p.group || p.group === group) && providerGroups[group].some((v) => v === p.vendor),
    ) ?? []
  );
}

/**
 * The AI tab: connections for task AI and voice AI, their model/voice catalogs and which model
 * does which job. Keys are checked and stored by the main process (safeStorage).
 */
export function AiPage({ api, mock }: { api: VoxMotionApi; mock?: boolean }) {
  const { t } = useTranslation();
  const [state, setState] = useState<AiState>();
  const [group, setGroup] = useState<ProviderGroup>('tasks');
  const [config, setConfig] = useState<ProviderConfig>(() => blank('tasks'));
  const [key, setKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [clearKey, setClearKey] = useState(false);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [routeModels, setRouteModels] = useState<Record<string, CatalogItem[]>>({});
  const [query, setQuery] = useState('');
  const [capability, setCapability] = useState('');
  const runTask = useRunTask();
  const [taskId, setTaskId] = useState<string>();
  const task = useTask(taskId);
  const busy = task?.status === 'running';
  const [error, setError] = useState<AiError>();
  const [message, setMessage] = useState('');
  const [routes, setRoutes] = useState<AiState['routes']>({});

  function update(value: AiState) {
    setState(value);
    setRoutes(value.routes);
  }

  useEffect(() => {
    let active = true;
    void api
      .aiState()
      .then((result) => {
        if (!active) return;
        if (result.ok) {
          update(result.data);
          setConfig(providersIn(result.data, 'tasks').at(-1) ?? blank('tasks'));
        } else setError(result.error);
      })
      .catch(() => {
        if (active) setError('storage');
      });
    return () => {
      active = false;
    };
  }, [api]);

  async function perform<T>(action: () => Promise<AiResult<T>>, done: (value: T) => void) {
    setError(undefined);
    setMessage('');
    const operation = runTask({
      title: text('ai.loading'),
      category: 'ai',
      run: () => action().catch((): AiResult<T> => ({ ok: false, error: 'storage' })),
    });
    setTaskId(operation.id);
    try {
      const result = await operation.result;
      if (result.ok) done(result.data);
      else setError(result.error);
    } catch {
      // The shared task center handles cancellation.
    }
  }

  function clearEditor(next: ProviderConfig) {
    setConfig(next);
    setKey('');
    setShowKey(false);
    setClearKey(false);
    setItems([]);
    setQuery('');
    setCapability('');
    setError(undefined);
    setMessage('');
  }

  function input() {
    return {
      ...config,
      id: config.id || crypto.randomUUID(),
      group: config.id ? config.group : group,
      name: config.name.trim() || VENDOR_NAMES[config.vendor],
      key: clearKey ? '' : key || undefined,
    };
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const payload = input();
    void perform(
      () => api.aiSave(payload),
      (value) => {
        update(value);
        const saved = value.providers.find((p) => p.id === payload.id);
        if (saved) clearEditor(saved);
        setMessage(t('ai.saved'));
      },
    );
  }

  function check() {
    const payload = input();
    void perform(
      () => api.aiCheck(payload, saveOnCheck),
      (result) => {
        if (result.state) {
          update(result.state);
          const saved = result.state.providers.find((p) => p.id === payload.id);
          if (saved) clearEditor(saved);
        }
        setMessage(
          t(result.state ? 'ai.connectedSaved' : 'ai.connected', { ms: result.latencyMs }),
        );
        setError(result.warning);
      },
    );
  }

  const help = keyHelp[config.vendor];
  const current = state?.providers.find((v) => v.id === config.id);
  const catalogReady =
    current &&
    current.vendor === config.vendor &&
    current.endpoint === config.endpoint &&
    !key &&
    !clearKey;
  const catalogKind = group === 'tasks' ? 'models' : 'voices';
  const visibleProviders = providersIn(state, group);
  const saveOnCheck = !current || Boolean(key.trim());
  const languages = [...new Set(items.flatMap((v) => v.languages ?? []))].sort();
  const filtered = items.filter(
    (item) =>
      [item.id, item.name, ...(item.languages ?? [])]
        .join(' ')
        .toLocaleLowerCase()
        .includes(query.toLocaleLowerCase()) &&
      (!capability ||
        (capability === 'image'
          ? item.image
          : capability === 'json'
            ? item.json
            : item.languages?.includes(capability))),
  );
  const connected = state?.providers.filter((p) => p.hasKey || p.vendor === 'local').length ?? 0;
  const assigned = jobs.filter((job) => routes[job]?.provider && routes[job]?.model).length;
  const flag = (value: boolean | null | undefined) =>
    value == null ? (
      <span className="vm-ai-flag vm-ai-flag--unknown">—</span>
    ) : (
      <span className={cx('vm-ai-flag', value && 'vm-ai-flag--yes')}>
        {t(value ? 'ai.yes' : 'ai.no')}
      </span>
    );

  return (
    <section
      className="vm-page vm-aistudio"
      id="ai-settings"
      data-testid="page-ai"
      aria-label={t('ai.title')}
    >
      <header className="vm-aistudio__hero">
        <div className="vm-aistudio__intro">
          <p className="vm-eyebrow vm-aistudio__eyebrow">
            <Icon name="sparkle" size={14} />
            {t('aiStudio.eyebrow')}
            {mock ? <span className="vm-aistudio__mock">{t('aiStudio.mock')}</span> : null}
          </p>
          <h1 className="vm-page__title">{t('ai.title')}</h1>
          <p className="vm-page__description">{t(`ai.sectionHelp.${group}`)}</p>
        </div>
        <dl className="vm-aistudio__stats">
          <div>
            <dt>{t('aiStudio.stats.connections')}</dt>
            <dd className="vm-num">{state?.providers.length ?? 0}</dd>
          </div>
          <div>
            <dt>{t('aiStudio.stats.ready')}</dt>
            <dd className="vm-num">{connected}</dd>
          </div>
          <div>
            <dt>{t('aiStudio.stats.jobs')}</dt>
            <dd className="vm-num">
              {assigned}/{jobs.length}
            </dd>
          </div>
        </dl>
      </header>

      <SegmentedControl
        className="vm-aistudio__groups"
        data-testid="ai-group"
        label={t('ai.title')}
        value={group}
        onChange={(value) => {
          if (busy || value === group) return;
          setGroup(value);
          clearEditor(providersIn(state, value).at(-1) ?? blank(value));
        }}
        options={(['tasks', 'speech'] as const).map((value) => ({
          id: value,
          label: t(`ai.sections.${value}`),
          icon: <Icon name={value === 'tasks' ? 'bot' : 'mic'} size={16} />,
        }))}
      />

      {error ? (
        <div className="vm-ai-banner vm-ai-banner--error" role="alert">
          <Icon name="alertOctagon" size={18} />
          <span>{t(`ai.errors.${error}`)}</span>
          {error === 'missingKey' ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                document.getElementById('ai-provider-form')?.scrollIntoView({ block: 'nearest' });
                document.getElementById('ai-key')?.focus();
              }}
            >
              {t('ai.openSettings')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {message ? (
        <div className="vm-ai-banner vm-ai-banner--ok" role="status">
          <Icon name="checkCircle" size={18} />
          <span>{message}</span>
        </div>
      ) : null}
      {task?.visible && task.status === 'running' ? <TaskProgress task={task} compact /> : null}

      <div className="vm-aistudio__grid">
        <Card className="vm-aistudio__connections">
          <div className="vm-aistudio__card-title">
            <Icon name="plug" size={18} />
            <h2>{t('aiStudio.connections')}</h2>
          </div>
          <ul className="vm-ai-list">
            {visibleProviders.map((provider) => (
              <li key={provider.id}>
                <button
                  type="button"
                  className="vm-ai-list__item"
                  aria-pressed={provider.id === config.id}
                  disabled={busy}
                  onClick={() => clearEditor(provider)}
                >
                  <VendorBadge vendor={provider.vendor} />
                  <span className="vm-ai-list__text">
                    <span className="vm-ai-list__name">{provider.name}</span>
                    <span className="vm-ai-list__meta">{VENDOR_NAMES[provider.vendor]}</span>
                  </span>
                  <span
                    className={cx(
                      'vm-ai-status',
                      (provider.hasKey || provider.vendor === 'local') && 'vm-ai-status--ready',
                    )}
                  >
                    {t(
                      provider.hasKey || provider.vendor === 'local'
                        ? 'aiStudio.keySaved'
                        : 'aiStudio.noKey',
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {visibleProviders.length === 0 ? (
            <p className="vm-aistudio__empty">{t('aiStudio.emptyConnections')}</p>
          ) : null}
          <Button
            variant={config.id ? 'secondary' : 'primary'}
            icon={<Icon name="plus" size={16} />}
            disabled={busy}
            onClick={() => clearEditor(blank(group))}
            aria-pressed={!config.id}
            fullWidth
          >
            {t('ai.add')}
          </Button>
        </Card>

        <div className="vm-aistudio__main">
          <Card className="vm-aistudio__editor">
            <div className="vm-aistudio__editor-head">
              <VendorBadge vendor={config.vendor} size="lg" />
              <div>
                <h2>{config.name.trim() || (config.id ? current?.name : t('ai.add'))}</h2>
                <p>
                  {VENDOR_NAMES[config.vendor]}
                  {current ? (
                    <span
                      className={cx(
                        'vm-ai-status',
                        (current.hasKey || current.vendor === 'local') && 'vm-ai-status--ready',
                      )}
                    >
                      {t(
                        current.hasKey || current.vendor === 'local'
                          ? 'aiStudio.keySaved'
                          : 'aiStudio.noKey',
                      )}
                    </span>
                  ) : null}
                </p>
              </div>
            </div>
            <form onSubmit={save} id="ai-provider-form">
              <fieldset disabled={busy} className="vm-aistudio__form">
                <Select
                  label={t('ai.vendor')}
                  value={config.vendor}
                  onChange={(e) =>
                    clearEditor({ ...config, vendor: e.target.value as Vendor, endpoint: '' })
                  }
                  options={providerGroups[group].map((v) => ({ value: v, label: VENDOR_NAMES[v] }))}
                />
                <Input
                  label={t('ai.name')}
                  placeholder={VENDOR_NAMES[config.vendor]}
                  maxLength={100}
                  value={config.name}
                  onChange={(e) => setConfig({ ...config, name: e.target.value })}
                />
                {['compatible', 'local'].includes(config.vendor) ? (
                  <Input
                    className="vm-aistudio__wide"
                    label={t('ai.endpoint')}
                    type="url"
                    required
                    placeholder={t('ai.endpointExample')}
                    value={config.endpoint ?? ''}
                    onChange={(e) => {
                      setConfig({ ...config, endpoint: e.target.value });
                      setItems([]);
                      setMessage('');
                    }}
                  />
                ) : null}
                <div className="vm-aistudio__key vm-aistudio__wide">
                  <div className="vm-aistudio__key-field">
                    <Input
                      id="ai-key"
                      label={t(config.vendor === 'google' ? 'ai.googleToken' : 'ai.key')}
                      type={showKey ? 'text' : 'password'}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={current?.hasKey ? t('aiStudio.keyPlaceholder') : undefined}
                      disabled={clearKey}
                      value={key}
                      hint={t('ai.checkHelp')}
                      onChange={(e) => {
                        setKey(e.target.value);
                        setMessage('');
                        setError(undefined);
                      }}
                    />
                    <Button
                      className="vm-aistudio__eye"
                      variant="ghost"
                      size="sm"
                      icon={<Icon name={showKey ? 'eyeOff' : 'eye'} size={16} />}
                      aria-label={t(showKey ? 'aiStudio.hideKey' : 'aiStudio.showKey')}
                      aria-pressed={showKey}
                      onClick={() => setShowKey((v) => !v)}
                    />
                  </div>
                  {help ? (
                    <a
                      className="vm-aistudio__help"
                      href={help}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t('ai.help')}
                    >
                      <Icon name="info" size={16} />
                      {t('aiStudio.getKey')}
                    </a>
                  ) : null}
                </div>
                {current?.hasKey ? (
                  <Switch
                    className="vm-aistudio__wide"
                    label={t('ai.clearKey')}
                    checked={clearKey}
                    onChange={setClearKey}
                  />
                ) : null}
                {config.vendor === 'local' ? (
                  <p className="vm-aistudio__note vm-aistudio__wide">{t('ai.localHelp')}</p>
                ) : null}
                {config.vendor === 'google' ? (
                  <p className="vm-aistudio__note vm-aistudio__wide">{t('ai.googleHelp')}</p>
                ) : null}
                <div className="vm-aistudio__actions vm-aistudio__wide">
                  <Button variant="primary" icon={<Icon name="plug" size={16} />} onClick={check}>
                    {t(saveOnCheck ? 'ai.checkSave' : 'ai.check')}
                  </Button>
                  <Button type="submit" variant="secondary">
                    {t('ai.save')}
                  </Button>
                </div>
              </fieldset>
            </form>
          </Card>

          {catalogReady ? (
            <Card className="vm-aistudio__catalog">
              <div className="vm-aistudio__catalog-bar">
                <div className="vm-aistudio__card-title">
                  <Icon name={catalogKind === 'models' ? 'bot' : 'wave'} size={18} />
                  <h2>{t('ai.catalog')}</h2>
                  {items.length ? (
                    <span className="vm-aistudio__count vm-mono">{filtered.length}</span>
                  ) : null}
                </div>
                <div className="vm-aistudio__catalog-actions">
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busy || !current}
                    onClick={() =>
                      void perform(() => api.aiList(config.id, catalogKind, false), setItems)
                    }
                  >
                    {t(catalogKind === 'models' ? 'ai.models' : 'ai.voices')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Icon name="refresh" size={16} />}
                    disabled={busy || !current}
                    onClick={() =>
                      void perform(() => api.aiList(config.id, catalogKind, true), setItems)
                    }
                  >
                    {t('ai.refresh')}
                  </Button>
                </div>
              </div>
              <div className="vm-aistudio__filters">
                <Input
                  label={t('ai.search')}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <Select
                  label={t('ai.filter')}
                  value={capability}
                  onChange={(e) => setCapability(e.target.value)}
                >
                  <option value="">{t('ai.all')}</option>
                  {catalogKind === 'models' ? (
                    <>
                      <option value="image">{t('ai.image')}</option>
                      <option value="json">{t('ai.json')}</option>
                    </>
                  ) : null}
                  {languages.map((language) => (
                    <option key={language}>{language}</option>
                  ))}
                </Select>
              </div>
              {items.length > 0 ? (
                <div className="vm-ai-table">
                  <table>
                    <thead>
                      <tr>
                        <th>{t('ai.name')}</th>
                        <th>{t('ai.identifier')}</th>
                        {catalogKind === 'models' ? (
                          <>
                            <th>{t('ai.image')}</th>
                            <th>{t('ai.json')}</th>
                            <th>{t('ai.context')}</th>
                          </>
                        ) : (
                          <th>{t('ai.languages')}</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((item) => (
                        <tr key={item.id}>
                          <td className="vm-ai-table__name">{item.name}</td>
                          <td className="vm-mono vm-ai-table__id">{item.id}</td>
                          {catalogKind === 'models' ? (
                            <>
                              <td>{flag(item.image)}</td>
                              <td>{flag(item.json)}</td>
                              <td className="vm-mono">{item.context ?? '—'}</td>
                            </>
                          ) : (
                            <td>{item.languages?.join(', ') || '—'}</td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="vm-aistudio__empty">{t('aiStudio.catalogEmpty')}</p>
              )}
            </Card>
          ) : null}
        </div>
      </div>

      {group === 'tasks' && visibleProviders.length > 0 ? (
        <Card className="vm-aistudio__routes">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void perform(
                () => api.aiRoute(routes),
                (value) => {
                  update(value);
                  setMessage(t('ai.saved'));
                },
              );
            }}
          >
            <fieldset disabled={busy}>
              <div className="vm-aistudio__routes-head">
                <div>
                  <div className="vm-aistudio__card-title">
                    <Icon name="wand" size={18} />
                    <h2>{t('ai.routes')}</h2>
                  </div>
                  <p className="vm-aistudio__note">{t('aiStudio.routesHelp')}</p>
                </div>
                <Button type="submit" variant="primary">
                  {t('ai.saveRoutes')}
                </Button>
              </div>
              <div className="vm-aistudio__jobs">
                {jobs.map((job) => {
                  const route = routes[job];
                  const provider = route?.provider;
                  const available = provider
                    ? (routeModels[provider] ?? (provider === config.id ? items : []))
                    : [];
                  return (
                    <div key={job} className={cx('vm-ai-job', route && 'vm-ai-job--set')}>
                      <div className="vm-ai-job__head">
                        <span className="vm-ai-job__icon">
                          <Icon name={JOB_ICONS[job] ?? 'sparkle'} size={18} />
                        </span>
                        <span>
                          <strong>{t(`ai.jobs.${job}`)}</strong>
                          <small>{t(`aiStudio.jobHelp.${job}`)}</small>
                        </span>
                      </div>
                      <Select
                        label={t(`ai.jobs.${job}`)}
                        className="vm-ai-job__provider"
                        value={route?.provider ?? ''}
                        onChange={(e) => {
                          const next = { ...routes };
                          if (e.target.value) next[job] = { provider: e.target.value, model: '' };
                          else delete next[job];
                          setRoutes(next);
                          const chosen = e.target.value;
                          if (chosen && !routeModels[chosen])
                            void perform(
                              () => api.aiList(chosen, 'models'),
                              (models) =>
                                setRouteModels((previous) => ({ ...previous, [chosen]: models })),
                            );
                        }}
                      >
                        <option value="">{t('ai.unset')}</option>
                        {visibleProviders.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </Select>
                      {route ? (
                        <Input
                          label={t('ai.model')}
                          required
                          value={route.model}
                          list={`ai-models-${job}`}
                          onChange={(e) =>
                            setRoutes({ ...routes, [job]: { ...route, model: e.target.value } })
                          }
                        />
                      ) : null}
                      <datalist id={`ai-models-${job}`}>
                        {available.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </datalist>
                    </div>
                  );
                })}
              </div>
            </fieldset>
          </form>
        </Card>
      ) : null}
    </section>
  );
}
