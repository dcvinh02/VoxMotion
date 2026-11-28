import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  jobs,
  keyHelp,
  providerGroups,
  type ProviderGroup,
  type AiError,
  type AiResult,
  type AiState,
  type Budget,
  type CatalogItem,
  type ProviderConfig,
  type Vendor,
} from '@core/ai';
import type { VoxMotionApi } from '../../../preload/api';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { text } from '../../feedback/types';
import { TaskProgress } from '../../feedback/TaskProgress';
import './AiSettings.css';

const names: Record<Vendor, string> = {
  claude: 'Claude',
  openai: 'OpenAI',
  gemini: 'Gemini',
  compatible: 'OpenAI-compatible',
  elevenlabs: 'ElevenLabs',
  google: 'Google Cloud',
  local: 'Local TTS',
};
const blank = (group: ProviderGroup): ProviderConfig => ({
  id: '',
  name: '',
  vendor: providerGroups[group][0],
  endpoint: '',
  group,
});

function providersIn(state: AiState | undefined, group: ProviderGroup) {
  return (
    state?.providers.filter(
      (p) => (!p.group || p.group === group) && providerGroups[group].some((v) => v === p.vendor),
    ) ?? []
  );
}

export function AiSettings({ api, costs = false }: { api: VoxMotionApi; costs?: boolean }) {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<AiState>();
  const [group, setGroup] = useState<ProviderGroup>('tasks');
  const [config, setConfig] = useState<ProviderConfig>(() => blank('tasks'));
  const [key, setKey] = useState('');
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
  const [draft, setDraft] = useState<Budget>();
  const [routes, setRoutes] = useState<AiState['routes']>({});

  function update(value: AiState) {
    setState(value);
    setDraft(value.budget);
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
          if (!costs) setConfig(providersIn(result.data, 'tasks').at(-1) ?? blank('tasks'));
        } else setError(result.error);
      })
      .catch(() => {
        if (active) setError('storage');
      });
    return () => {
      active = false;
    };
  }, [api, costs]);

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
      name: config.name.trim() || names[config.vendor],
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
  const money = new Intl.NumberFormat(i18n.language, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 6,
  });
  const vnd = new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'VND' });
  const amount = money.format(state?.spent ?? 0);
  const budgetStatus =
    state &&
    (state.spent >= state.budget.limitUsd
      ? 'blocked'
      : state.spent >= state.budget.limitUsd * 0.8
        ? 'near'
        : undefined);
  const updateRate = (i: number, patch: Partial<Budget['rates'][number]>) => {
    if (draft)
      setDraft({
        ...draft,
        rates: draft.rates.map((rate, index) => (i === index ? { ...rate, ...patch } : rate)),
      });
  };

  return (
    <section
      className={`vm-ai ${costs ? 'vm-page' : 'vm-card vm-settings__card'}`}
      id="ai-settings"
      data-testid={costs ? 'page-costs' : 'settings-ai'}
      aria-label={t(costs ? 'ai.costs' : 'ai.title')}
    >
      {costs ? (
        <h1>{t('ai.costs')}</h1>
      ) : (
        <header className="vm-ai__header">
          <h2>{t('ai.title')}</h2>
          <nav className="vm-ai__switch" aria-label={t('ai.title')}>
            {(['tasks', 'speech'] as const).map((value) => (
              <button
                key={value}
                type="button"
                disabled={busy}
                aria-pressed={value === group}
                onClick={() => {
                  if (value === group) return;
                  setGroup(value);
                  clearEditor(providersIn(state, value).at(-1) ?? blank(value));
                }}
              >
                {t(`ai.sections.${value}`)}
              </button>
            ))}
          </nav>
          <p>{t(`ai.sectionHelp.${group}`)}</p>
        </header>
      )}
      {error && (
        <p role="alert">
          {t(`ai.errors.${error}`)}
          {error === 'missingKey' && (
            <button
              type="button"
              onClick={() => {
                document.getElementById('ai-provider-form')?.scrollIntoView({ block: 'nearest' });
                document.getElementById('ai-key')?.focus();
              }}
            >
              {t('ai.openSettings')}
            </button>
          )}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {task?.visible && task.status === 'running' && <TaskProgress task={task} compact />}
      {state &&
        (costs && draft ? (
          <>
            <p>
              {t('ai.total', { amount, local: vnd.format(state.spent * state.budget.usdToVnd) })}
            </p>
            {budgetStatus && <p role="status">{t(`ai.${budgetStatus}`)}</p>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void perform(
                  () => api.aiBudget(draft),
                  (value) => {
                    update(value);
                    setMessage(t('ai.saved'));
                  },
                );
              }}
            >
              <fieldset disabled={busy}>
                <div className="vm-ai__row">
                  <label>
                    {t('ai.limit')}
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      value={draft.limitUsd}
                      onChange={(e) =>
                        setDraft({ ...draft, limitUsd: e.target.valueAsNumber || 0 })
                      }
                    />
                  </label>
                  <label>
                    {t('ai.exchange')}
                    <input
                      type="number"
                      min="1"
                      step="any"
                      required
                      value={draft.usdToVnd}
                      onChange={(e) =>
                        setDraft({ ...draft, usdToVnd: e.target.valueAsNumber || 0 })
                      }
                    />
                  </label>
                </div>
                <h2>{t('ai.rates')}</h2>
                {draft.rates.map((rate, i) => (
                  <div className="vm-ai__row" key={i}>
                    <label>
                      {t('ai.provider')}
                      <select
                        required
                        value={rate.provider}
                        onChange={(e) => updateRate(i, { provider: e.target.value })}
                      >
                        <option value="" />
                        {state.providers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {t('ai.model')}
                      <input
                        required
                        value={rate.model}
                        onChange={(e) => updateRate(i, { model: e.target.value })}
                      />
                    </label>
                    {(['input', 'output', 'chars'] as const).map((metric) => (
                      <label key={metric}>
                        {t(`ai.${metric}`)}
                        <input
                          type="number"
                          min="0"
                          step="any"
                          required
                          value={rate[metric]}
                          onChange={(e) => updateRate(i, { [metric]: e.target.valueAsNumber || 0 })}
                        />
                      </label>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({ ...draft, rates: draft.rates.filter((_, index) => i !== index) })
                      }
                    >
                      {t('ai.remove')}
                    </button>
                  </div>
                ))}
                <div className="vm-ai__row">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        rates: [
                          ...draft.rates,
                          {
                            provider: state.providers[0]?.id ?? '',
                            model: '',
                            input: 0,
                            output: 0,
                            chars: 0,
                          },
                        ],
                      })
                    }
                  >
                    {t('ai.addRate')}
                  </button>
                  <button>{t('ai.save')}</button>
                </div>
              </fieldset>
            </form>
            <h2>{t('ai.history')}</h2>
            {state.history.length ? (
              <table>
                <thead>
                  <tr>
                    <th>{t('ai.date')}</th>
                    <th>{t('ai.provider')}</th>
                    <th>{t('ai.model')}</th>
                    <th>{t('ai.currency')}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...state.history].reverse().map((entry, i) => (
                    <tr key={i}>
                      <td>{new Date(entry.date).toLocaleString(i18n.language)}</td>
                      <td>
                        {state.providers.find((p) => p.id === entry.provider)?.name ??
                          entry.provider}
                      </td>
                      <td>{entry.model}</td>
                      <td>{money.format(entry.usd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>{t('ai.noCosts')}</p>
            )}
          </>
        ) : (
          <>
            <form onSubmit={save} id="ai-provider-form">
              <fieldset disabled={busy}>
                <div className="vm-ai__row">
                  <label>
                    {t('ai.provider')}
                    <select
                      aria-label={t('ai.provider')}
                      value={config.id}
                      onChange={(e) =>
                        clearEditor(
                          visibleProviders.find((v) => v.id === e.target.value) ?? blank(group),
                        )
                      }
                    >
                      <option value="">{t('ai.add')}</option>
                      {visibleProviders.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('ai.vendor')}
                    <select
                      aria-label={t('ai.vendor')}
                      value={config.vendor}
                      onChange={(e) => {
                        clearEditor({ ...config, vendor: e.target.value as Vendor, endpoint: '' });
                      }}
                    >
                      {providerGroups[group].map((v) => (
                        <option key={v} value={v}>
                          {names[v]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('ai.name')}
                    <input
                      placeholder={names[config.vendor]}
                      maxLength={100}
                      value={config.name}
                      onChange={(e) => setConfig({ ...config, name: e.target.value })}
                    />
                  </label>
                </div>
                {['compatible', 'local'].includes(config.vendor) && (
                  <label>
                    {t('ai.endpoint')}
                    <input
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
                  </label>
                )}
                <div className="vm-ai__row">
                  <label>
                    {t(config.vendor === 'google' ? 'ai.googleToken' : 'ai.key')}
                    <input
                      id="ai-key"
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={current?.hasKey ? '••••••••' : undefined}
                      disabled={clearKey}
                      value={key}
                      onChange={(e) => {
                        setKey(e.target.value);
                        setMessage('');
                        setError(undefined);
                      }}
                    />
                  </label>
                  {current?.hasKey && (
                    <label>
                      <input
                        type="checkbox"
                        checked={clearKey}
                        onChange={(e) => setClearKey(e.target.checked)}
                      />{' '}
                      {t('ai.clearKey')}
                    </label>
                  )}
                  {help && (
                    <a
                      className="vm-ai__help"
                      href={help}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t('ai.help')}
                    >
                      ?
                    </a>
                  )}
                  <button
                    className="vm-ai__primary"
                    type="button"
                    onClick={() => {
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
                            t(result.state ? 'ai.connectedSaved' : 'ai.connected', {
                              ms: result.latencyMs,
                            }),
                          );
                          setError(result.warning);
                        },
                      );
                    }}
                  >
                    {t(saveOnCheck ? 'ai.checkSave' : 'ai.check')}
                  </button>
                  <button>{t('ai.save')}</button>
                </div>
                <p className="vm-ai__hint">{t('ai.checkHelp')}</p>
                {config.vendor === 'local' && <p>{t('ai.localHelp')}</p>}
                {config.vendor === 'google' && <p>{t('ai.googleHelp')}</p>}
              </fieldset>
            </form>
            {catalogReady && (
              <>
                <div className="vm-ai__row">
                  {[false, true].map((refresh) => (
                    <button
                      key={String(refresh)}
                      type="button"
                      disabled={busy || !current}
                      onClick={() =>
                        void perform(() => api.aiList(config.id, catalogKind, refresh), setItems)
                      }
                    >
                      {t(
                        refresh
                          ? 'ai.refresh'
                          : catalogKind === 'models'
                            ? 'ai.models'
                            : 'ai.voices',
                      )}
                    </button>
                  ))}
                  <label>
                    {t('ai.search')}
                    <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
                  </label>
                  <label>
                    {t('ai.filter')}
                    <select
                      aria-label={t('ai.filter')}
                      value={capability}
                      onChange={(e) => setCapability(e.target.value)}
                    >
                      <option value="">{t('ai.all')}</option>
                      {catalogKind === 'models' && (
                        <>
                          <option value="image">{t('ai.image')}</option>
                          <option value="json">{t('ai.json')}</option>
                        </>
                      )}
                      {languages.map((language) => (
                        <option key={language}>{language}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {items.length > 0 && (
                  <div className="vm-ai__table">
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
                            <td>{item.name}</td>
                            <td>{item.id}</td>
                            {catalogKind === 'models' ? (
                              <>
                                <td>
                                  {item.image == null ? '—' : t(item.image ? 'ai.yes' : 'ai.no')}
                                </td>
                                <td>
                                  {item.json == null ? '—' : t(item.json ? 'ai.yes' : 'ai.no')}
                                </td>
                                <td>{item.context ?? '—'}</td>
                              </>
                            ) : (
                              <td>{item.languages?.join(', ') || '—'}</td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
            {group === 'tasks' && visibleProviders.length > 0 && (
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
                  <legend>{t('ai.routes')}</legend>
                  {jobs.map((job) => (
                    <div className="vm-ai__row" key={job}>
                      <label>
                        {t(`ai.jobs.${job}`)}
                        <select
                          aria-label={t(`ai.jobs.${job}`)}
                          value={routes[job]?.provider ?? ''}
                          onChange={(e) => {
                            const next = { ...routes };
                            if (e.target.value) next[job] = { provider: e.target.value, model: '' };
                            else delete next[job];
                            setRoutes(next);
                            const provider = e.target.value;
                            if (provider && !routeModels[provider])
                              void perform(
                                () => api.aiList(provider, 'models'),
                                (models) =>
                                  setRouteModels((previous) => ({
                                    ...previous,
                                    [provider]: models,
                                  })),
                              );
                          }}
                        >
                          <option value="">{t('ai.unset')}</option>
                          {visibleProviders.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      {routes[job] && (
                        <label>
                          {t('ai.model')}
                          <input
                            required
                            value={routes[job].model}
                            list={`ai-models-${job}`}
                            onChange={(e) => {
                              const route = routes[job];
                              if (route)
                                setRoutes({
                                  ...routes,
                                  [job]: { ...route, model: e.target.value },
                                });
                            }}
                          />
                        </label>
                      )}
                    </div>
                  ))}
                  {jobs.map((job) => {
                    const provider = routes[job]?.provider;
                    const available = provider
                      ? (routeModels[provider] ?? (provider === config.id ? items : []))
                      : [];
                    return (
                      <datalist key={job} id={`ai-models-${job}`}>
                        {available.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </datalist>
                    );
                  })}
                  <button>{t('ai.saveRoutes')}</button>
                </fieldset>
              </form>
            )}
          </>
        ))}
    </section>
  );
}
