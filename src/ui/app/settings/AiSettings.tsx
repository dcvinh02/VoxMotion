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
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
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
  const [historyFilter, setHistoryFilter] = useState('');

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
    maximumFractionDigits: 4,
  });
  const moneyPrecise = new Intl.NumberFormat(i18n.language, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 6,
  });
  const vnd = new Intl.NumberFormat(i18n.language, {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  });
  const amount = money.format(state?.spent ?? 0);
  const budgetStatus =
    state &&
    (state.spent >= state.budget.limitUsd
      ? 'blocked'
      : state.spent >= state.budget.limitUsd * 0.8
        ? 'near'
        : undefined);
  const currentMonth = new Date().toISOString().slice(0, 7);
  const monthHistory = (state?.history ?? []).filter((entry) =>
    entry.date.startsWith(currentMonth),
  );
  const breakdownMap = new Map<
    string,
    { provider: string; model: string; usd: number; count: number }
  >();
  for (const entry of monthHistory) {
    const k = `${entry.provider}::${entry.model}`;
    const prev = breakdownMap.get(k);
    if (prev) {
      prev.usd += entry.usd;
      prev.count += 1;
    } else {
      breakdownMap.set(k, {
        provider: entry.provider,
        model: entry.model,
        usd: entry.usd,
        count: 1,
      });
    }
  }
  const breakdown = [...breakdownMap.values()].sort((a, b) => b.usd - a.usd);
  const visibleHistory = [...(state?.history ?? [])]
    .reverse()
    .filter((entry) => !historyFilter || entry.provider === historyFilter);
  const usedPct =
    state && state.budget.limitUsd > 0
      ? Math.min(100, Math.round((state.spent / state.budget.limitUsd) * 100))
      : state?.spent
        ? 100
        : 0;
  const remainingUsd = state ? Math.max(0, state.budget.limitUsd - state.spent) : 0;
  const providerName = (id: string) => state?.providers.find((p) => p.id === id)?.name ?? id;
  const updateRate = (i: number, patch: Partial<Budget['rates'][number]>) => {
    if (draft)
      setDraft({
        ...draft,
        rates: draft.rates.map((rate, index) => (i === index ? { ...rate, ...patch } : rate)),
      });
  };

  return (
    <section
      className={`vm-ai ${costs ? 'vm-page vm-costs' : 'vm-card vm-settings__card'}`}
      id="ai-settings"
      data-testid={costs ? 'page-costs' : 'settings-ai'}
      aria-label={t(costs ? 'ai.costs' : 'ai.title')}
    >
      {costs ? (
        <header className="vm-costs__head">
          <div>
            <h1>{t('ai.costs')}</h1>
            <p className="vm-ai__hint">{t('ai.costDashboard.subtitle')}</p>
          </div>
          {state && (
            <span
              className={`vm-costs__badge vm-costs__badge--${budgetStatus ?? 'ok'}`}
              data-testid="costs-status-badge"
            >
              {t(
                budgetStatus === 'blocked'
                  ? 'ai.costDashboard.statusBlocked'
                  : budgetStatus === 'near'
                    ? 'ai.costDashboard.statusNear'
                    : 'ai.costDashboard.statusOk',
              )}
            </span>
          )}
        </header>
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
          <div className="vm-costs__layout">
            {/* KPI Summary Row */}
            <div className="vm-costs__kpis">
              <Card className="vm-costs__kpi">
                <span className="vm-costs__kpi-label">{t('ai.costDashboard.spentLabel')}</span>
                <strong className="vm-costs__kpi-value vm-mono">{amount}</strong>
                <span className="vm-costs__kpi-sub vm-mono">
                  {vnd.format(state.spent * state.budget.usdToVnd)}
                </span>
                <div className="vm-costs__meter" aria-hidden="true">
                  <span
                    className={`vm-costs__meter-fill vm-costs__meter-fill--${budgetStatus ?? 'ok'}`}
                    style={{ width: `${usedPct}%` }}
                  />
                </div>
                <span className="vm-costs__kpi-foot">
                  {t('ai.costDashboard.usedPercent', { pct: usedPct })} ·{' '}
                  {t('ai.costDashboard.capOf', { cap: money.format(state.budget.limitUsd) })}
                </span>
              </Card>

              <Card className="vm-costs__kpi">
                <span className="vm-costs__kpi-label">{t('ai.costDashboard.remainingLabel')}</span>
                <strong className="vm-costs__kpi-value vm-mono">
                  {money.format(remainingUsd)}
                </strong>
                <span className="vm-costs__kpi-sub vm-mono">
                  {vnd.format(remainingUsd * state.budget.usdToVnd)}
                </span>
                <span className="vm-costs__kpi-foot">
                  {t('ai.total', {
                    amount,
                    local: vnd.format(state.spent * state.budget.usdToVnd),
                  })}
                </span>
              </Card>

              <Card className="vm-costs__kpi">
                <span className="vm-costs__kpi-label">{t('ai.costDashboard.activityLabel')}</span>
                <strong className="vm-costs__kpi-value">
                  {t('ai.costDashboard.callsCount', { count: monthHistory.length })}
                </strong>
                <span className="vm-costs__kpi-sub vm-mono">
                  {vnd.format(state.budget.usdToVnd)} / {t('ai.currency')}
                </span>
                <span className="vm-costs__kpi-foot">{t('ai.costDashboard.unitHint')}</span>
              </Card>
            </div>

            {budgetStatus && <p role="status">{t(`ai.${budgetStatus}`)}</p>}

            {/* Budget Cap + Structured Rates Form */}
            <form
              className="vm-costs__form"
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
              <fieldset disabled={busy} className="vm-costs__fieldset">
                <Card className="vm-costs__card">
                  <div className="vm-costs__card-head">
                    <div>
                      <h2>{t('ai.costDashboard.budgetCard')}</h2>
                      <p className="vm-ai__hint">{t('ai.costDashboard.ratesHint')}</p>
                    </div>
                    <Button variant="primary" size="sm" type="submit">
                      {t('ai.save')}
                    </Button>
                  </div>
                  <div className="vm-costs__budget-grid">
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
                </Card>

                <Card className="vm-costs__card">
                  <div className="vm-costs__card-head">
                    <div>
                      <h2>{t('ai.rates')}</h2>
                      <p className="vm-ai__hint">{t('ai.costDashboard.ratesHint')}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={<Icon name="plus" size={14} />}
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
                    </Button>
                  </div>
                  {draft.rates.length ? (
                    <div className="vm-costs__rates-wrap">
                      <table className="vm-costs__rates-table">
                        <thead>
                          <tr>
                            <th>{t('ai.provider')}</th>
                            <th>{t('ai.model')}</th>
                            <th className="vm-costs__num">{t('ai.input')}</th>
                            <th className="vm-costs__num">{t('ai.output')}</th>
                            <th className="vm-costs__num">{t('ai.chars')}</th>
                            <th className="vm-costs__act" />
                          </tr>
                        </thead>
                        <tbody>
                          {draft.rates.map((rate, i) => {
                            const prov = state.providers.find((p) => p.id === rate.provider);
                            const isSpeech = prov?.group === 'speech';
                            return (
                              <tr key={i}>
                                <td>
                                  <select
                                    aria-label={t('ai.provider')}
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
                                </td>
                                <td>
                                  <input
                                    aria-label={t('ai.model')}
                                    required
                                    className="vm-mono"
                                    value={rate.model}
                                    onChange={(e) => updateRate(i, { model: e.target.value })}
                                  />
                                </td>
                                {(['input', 'output', 'chars'] as const).map((metric) => {
                                  const muted =
                                    (isSpeech && metric !== 'chars') ||
                                    (!isSpeech && prov?.group === 'tasks' && metric === 'chars');
                                  return (
                                    <td
                                      key={metric}
                                      className={`vm-costs__num${muted ? ' is-muted' : ''}`}
                                    >
                                      <input
                                        aria-label={t(`ai.${metric}`)}
                                        type="number"
                                        min="0"
                                        step="any"
                                        required
                                        className="vm-mono"
                                        value={rate[metric]}
                                        onChange={(e) =>
                                          updateRate(i, {
                                            [metric]: e.target.valueAsNumber || 0,
                                          })
                                        }
                                      />
                                    </td>
                                  );
                                })}
                                <td className="vm-costs__act">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    aria-label={t('ai.remove')}
                                    icon={<Icon name="trash" size={14} />}
                                    onClick={() =>
                                      setDraft({
                                        ...draft,
                                        rates: draft.rates.filter((_, index) => i !== index),
                                      })
                                    }
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="vm-ai__hint">{t('ai.costDashboard.noRates')}</p>
                  )}
                </Card>
              </fieldset>
            </form>

            {/* Monthly Breakdown by Service/Model */}
            {breakdown.length > 0 && (
              <Card className="vm-costs__card">
                <h2>{t('ai.costDashboard.breakdownTitle')}</h2>
                <div className="vm-costs__breakdown">
                  {breakdown.map((row) => {
                    const share =
                      state.spent > 0 ? Math.max(4, Math.round((row.usd / state.spent) * 100)) : 0;
                    return (
                      <div key={`${row.provider}-${row.model}`} className="vm-costs__breakdown-row">
                        <div className="vm-costs__breakdown-meta">
                          <strong>{providerName(row.provider)}</strong>
                          <span className="vm-mono vm-costs__model-chip">{row.model}</span>
                          <span className="vm-ai__hint">
                            {t('ai.costDashboard.callsCount', { count: row.count })}
                          </span>
                        </div>
                        <div className="vm-costs__breakdown-bar" aria-hidden="true">
                          <span style={{ width: `${share}%` }} />
                        </div>
                        <div className="vm-costs__breakdown-val vm-mono">
                          <strong>{money.format(row.usd)}</strong>
                          <span>{vnd.format(row.usd * state.budget.usdToVnd)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {/* Detailed History Table */}
            <Card className="vm-costs__card">
              <div className="vm-costs__card-head">
                <h2>{t('ai.history')}</h2>
                {state.providers.length > 1 && (
                  <select
                    aria-label={t('ai.provider')}
                    value={historyFilter}
                    onChange={(e) => setHistoryFilter(e.target.value)}
                  >
                    <option value="">{t('ai.costDashboard.allProviders')}</option>
                    {state.providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {visibleHistory.length ? (
                <div className="vm-ai__table vm-costs__history-table">
                  <table>
                    <thead>
                      <tr>
                        <th>{t('ai.date')}</th>
                        <th>{t('ai.provider')}</th>
                        <th>{t('ai.model')}</th>
                        <th className="vm-costs__num">{t('ai.currency')}</th>
                        <th className="vm-costs__num">{t('ai.costDashboard.vndColumn')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleHistory.map((entry, i) => (
                        <tr key={i}>
                          <td className="vm-mono">
                            {new Date(entry.date).toLocaleString(i18n.language)}
                          </td>
                          <td>{providerName(entry.provider)}</td>
                          <td className="vm-mono">{entry.model}</td>
                          <td className="vm-costs__num vm-mono">
                            {moneyPrecise.format(entry.usd)}
                          </td>
                          <td className="vm-costs__num vm-mono">
                            {vnd.format(entry.usd * state.budget.usdToVnd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="vm-ai__hint">{t('ai.noCosts')}</p>
              )}
            </Card>
          </div>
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
