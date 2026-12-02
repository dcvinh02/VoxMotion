import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { providerGroups, type AiError, type AiResult, type AiState, type Budget } from '@core/ai';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { cx } from '../../components/cx';
import { Icon, type IconName } from '../../components/Icon';
import { Input } from '../../components/Input';
import { Select } from '../../components/Select';
import { InfoTip, Tooltip } from '../../components/Tooltip';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';
import { routeHref } from '../routes';
import { VendorBadge } from '../ai/VendorBadge';
import { budgetStatus, byProvider, dailyTotals, inMonth, type BudgetStatus } from './costStats';
import { DailyChart } from './DailyChart';
import './CostsPage.css';

const PRESETS = [5, 10, 20, 50] as const;
const STATUS_ICON: Record<BudgetStatus, IconName> = {
  unset: 'info',
  ok: 'checkCircle',
  near: 'alert',
  blocked: 'alertOctagon',
};

/** Costs tab: monthly AI spend, 80% warning meter, daily chart, provider breakdown, cap & rates. */
export function CostsPage({ api }: { api: VoxMotionApi }) {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<AiState>();
  const [draft, setDraft] = useState<Budget>();
  const [historyFilter, setHistoryFilter] = useState('');
  const [error, setError] = useState<AiError>();
  const [message, setMessage] = useState('');
  const runTask = useRunTask();
  const [taskId, setTaskId] = useState<string>();
  const task = useTask(taskId);
  const busy = task?.status === 'running';
  const [now] = useState(() => new Date());

  useEffect(() => {
    let active = true;
    void api.aiState().then(
      (result) => {
        if (!active) return;
        if (result.ok) {
          setState(result.data);
          setDraft(result.data.budget);
        } else setError(result.error);
      },
      () => active && setError('storage'),
    );
    return () => {
      active = false;
    };
  }, [api]);

  async function perform(action: () => Promise<AiResult<AiState>>) {
    setError(undefined);
    setMessage('');
    const operation = runTask({
      title: text('ai.loading'),
      category: 'ai',
      run: () => action().catch((): AiResult<AiState> => ({ ok: false, error: 'storage' })),
    });
    setTaskId(operation.id);
    try {
      const result = await operation.result;
      if (result.ok) {
        setState(result.data);
        setDraft(result.data.budget);
        setMessage(t('ai.saved'));
      } else setError(result.error);
    } catch {
      // The shared task center handles cancellation.
    }
  }

  const usd = useMemo(
    () =>
      new Intl.NumberFormat(i18n.language, {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: 4,
      }),
    [i18n.language],
  );
  const usdShort = useMemo(
    () =>
      new Intl.NumberFormat(i18n.language, {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 2,
      }),
    [i18n.language],
  );
  const vnd = useMemo(
    () =>
      new Intl.NumberFormat(i18n.language, {
        style: 'currency',
        currency: 'VND',
        maximumFractionDigits: 0,
      }),
    [i18n.language],
  );
  const monthName = new Intl.DateTimeFormat(i18n.language, {
    month: 'long',
    year: 'numeric',
  }).format(now);

  if (!state || !draft) {
    return (
      <section className="vm-page vm-costs" data-testid="page-costs" aria-label={t('ai.costs')}>
        <h1 className="vm-page__title">{t('ai.costs')}</h1>
        {error ? (
          <div className="vm-ai-banner vm-ai-banner--error" role="alert">
            <Icon name="alertOctagon" size={18} />
            <span>{t(`ai.errors.${error}`)}</span>
          </div>
        ) : null}
      </section>
    );
  }

  const limit = state.budget.limitUsd;
  const status = budgetStatus(state.spent, limit);
  const percent = limit > 0 ? Math.min(100, (state.spent / limit) * 100) : 0;
  const month = inMonth(state.history, now);
  const providers = byProvider(state.history, now);
  const providerOf = (id: string) => state.providers.find((p) => p.id === id);
  const providerName = (id: string) => providerOf(id)?.name ?? id;
  const providerVendor = (id: string) => providerOf(id)?.vendor;
  const isSpeechProvider = (id: string) => {
    const p = providerOf(id);
    if (!p) return false;
    return p.group === 'speech' || (!p.group && providerGroups.speech.some((v) => v === p.vendor));
  };
  const average = month.length ? state.spent / month.length : 0;
  const historyProviders = [...new Set(state.history.map((h) => h.provider))];
  const filteredHistory = [...state.history]
    .reverse()
    .filter((entry) => !historyFilter || entry.provider === historyFilter);
  const updateRate = (i: number, patch: Partial<Budget['rates'][number]>) =>
    setDraft({
      ...draft,
      rates: draft.rates.map((rate, index) => (i === index ? { ...rate, ...patch } : rate)),
    });

  return (
    <section className="vm-page vm-costs" data-testid="page-costs" aria-label={t('ai.costs')}>
      <header className="vm-costs__page-head">
        <div>
          <h1 className="vm-page__title">{t('ai.costs')}</h1>
          <p className="vm-page__description">{t('costsPage.description')}</p>
        </div>
        <Tooltip content={t('tooltips.costs.goAi')} placement="bottom" align="end">
          <Button
            size="sm"
            variant="secondary"
            icon={<Icon name="sparkle" size={15} />}
            onClick={() => {
              window.location.hash = routeHref('ai');
            }}
          >
            {t('ai.title')}
          </Button>
        </Tooltip>
      </header>

      {error ? (
        <div className="vm-ai-banner vm-ai-banner--error" role="alert">
          <Icon name="alertOctagon" size={18} />
          <span>{t(`ai.errors.${error}`)}</span>
        </div>
      ) : null}
      {message ? (
        <div className="vm-ai-banner vm-ai-banner--ok" role="status">
          <Icon name="checkCircle" size={18} />
          <span>{message}</span>
        </div>
      ) : null}
      {task?.visible && task.status === 'running' ? <TaskProgress task={task} compact /> : null}

      <div className={cx('vm-costs__hero', `vm-costs__hero--${status}`)} data-testid="cost-summary">
        <div className="vm-costs__spent">
          <p className="vm-eyebrow">{t('costsPage.thisMonth', { month: monthName })}</p>
          <p className="vm-costs__amount vm-mono">{usd.format(state.spent)}</p>
          <p className="vm-costs__local vm-mono">
            {vnd.format(state.spent * state.budget.usdToVnd)}
          </p>
          <div className="vm-costs__meter" aria-hidden="true">
            <span className="vm-costs__meter-fill" style={{ width: `${percent}%` }} />
            <span className="vm-costs__meter-mark" title={t('costsPage.warnAt')} />
          </div>
          <p className={cx('vm-costs__status', `vm-costs__status--${status}`)} role="status">
            <Icon name={STATUS_ICON[status]} size={16} />
            {status === 'unset'
              ? t('costsPage.status.unset')
              : status === 'ok'
                ? t('costsPage.status.ok', { percent: Math.round(percent) })
                : t(`ai.${status}`)}
          </p>
        </div>
        <dl className="vm-costs__kpis">
          <div>
            <dt>{t('costsPage.kpi.limit')}</dt>
            <dd className="vm-mono">{limit > 0 ? usdShort.format(limit) : '—'}</dd>
          </div>
          <div>
            <dt>{t('costsPage.kpi.remaining')}</dt>
            <dd className="vm-mono">
              {limit > 0 ? usdShort.format(Math.max(0, limit - state.spent)) : '—'}
            </dd>
          </div>
          <div>
            <dt>{t('costsPage.kpi.calls')}</dt>
            <dd className="vm-mono">{month.length}</dd>
          </div>
          <div>
            <dt>{t('costsPage.kpi.average')}</dt>
            <dd className="vm-mono">{usd.format(average)}</dd>
          </div>
        </dl>
      </div>

      <div className="vm-costs__grid">
        <Card className="vm-costs__chart-card">
          <div className="vm-aistudio__card-title">
            <Icon name="trend" size={18} />
            <h2>{t('costsPage.daily')}</h2>
            <InfoTip content={t('tooltips.costs.dailyChart')} label={t('costsPage.daily')} />
          </div>
          {month.length ? (
            <DailyChart
              values={dailyTotals(state.history, now)}
              today={now.getDate()}
              format={(v) => usd.format(v)}
            />
          ) : (
            <div className="vm-costs__empty">
              <Icon name="calendar" size={28} />
              <p>{t('costsPage.noMonthCosts')}</p>
            </div>
          )}
        </Card>
        <Card className="vm-costs__providers">
          <div className="vm-aistudio__card-title">
            <Icon name="bot" size={18} />
            <h2>{t('costsPage.byProvider')}</h2>
          </div>
          {providers.length ? (
            <ul className="vm-costs__shares">
              {providers.map((share) => {
                const vendor = providerVendor(share.provider);
                return (
                  <li key={share.provider}>
                    <div className="vm-costs__share-head">
                      {vendor ? <VendorBadge vendor={vendor} size="sm" /> : null}
                      <span className="vm-costs__share-name">{providerName(share.provider)}</span>
                      <span className="vm-mono">{usd.format(share.usd)}</span>
                    </div>
                    <div className="vm-costs__share-bar">
                      <span style={{ width: `${Math.max(2, share.share * 100)}%` }} />
                    </div>
                    <span className="vm-costs__share-meta">
                      {t('costsPage.share', {
                        percent: Math.round(share.share * 100),
                        calls: share.calls,
                      })}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="vm-costs__empty">
              <Icon name="coins" size={28} />
              <p>{t('costsPage.noMonthCosts')}</p>
            </div>
          )}
        </Card>
      </div>

      <form
        className="vm-costs__form"
        onSubmit={(e) => {
          e.preventDefault();
          void perform(() => api.aiBudget(draft));
        }}
      >
        <fieldset disabled={busy}>
          <Card className="vm-costs__budget">
            <div className="vm-aistudio__card-title">
              <Icon name="coins" size={18} />
              <h2>{t('costsPage.budgetTitle')}</h2>
              <InfoTip content={t('tooltips.costs.budgetCap')} label={t('costsPage.budgetTitle')} />
            </div>
            <p className="vm-aistudio__note">{t('costsPage.budgetHelp')}</p>
            <Input
              label={t('ai.limit')}
              type="number"
              min="0"
              step="any"
              required
              value={draft.limitUsd}
              onChange={(e) => setDraft({ ...draft, limitUsd: e.target.valueAsNumber || 0 })}
            />
            <div className="vm-costs__presets" role="group" aria-label={t('costsPage.presets')}>
              {PRESETS.map((amount) => (
                <Button
                  key={amount}
                  size="sm"
                  variant={draft.limitUsd === amount ? 'primary' : 'secondary'}
                  onClick={() => setDraft({ ...draft, limitUsd: amount })}
                >
                  {usdShort.format(amount)}
                </Button>
              ))}
            </div>
            <Input
              label={t('ai.exchange')}
              type="number"
              min="1"
              step="any"
              required
              value={draft.usdToVnd}
              onChange={(e) => setDraft({ ...draft, usdToVnd: e.target.valueAsNumber || 1 })}
            />
            <Button type="submit" variant="primary" fullWidth>
              {t('ai.save')}
            </Button>
          </Card>

          <Card className="vm-costs__rates">
            <div className="vm-costs__rates-head">
              <div className="vm-aistudio__card-title">
                <Icon name="list" size={18} />
                <h2>{t('ai.rates')}</h2>
                <InfoTip content={t('tooltips.costs.ratesTable')} label={t('ai.rates')} />
              </div>
              <Button
                size="sm"
                variant="secondary"
                icon={<Icon name="plus" size={16} />}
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
            <p className="vm-aistudio__note">{t('costsPage.ratesHelp')}</p>
            {draft.rates.length ? (
              <div className="vm-costs__rate-list">
                {draft.rates.map((rate, i) => {
                  const speech = isSpeechProvider(rate.provider);
                  return (
                    <div className="vm-costs__rate" key={i}>
                      <Select
                        label={t('ai.provider')}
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
                      </Select>
                      <Input
                        label={t('ai.model')}
                        required
                        value={rate.model}
                        onChange={(e) => updateRate(i, { model: e.target.value })}
                      />
                      {(['input', 'output', 'chars'] as const).map((metric) => {
                        const muted =
                          (speech && metric !== 'chars') || (!speech && metric === 'chars');
                        return (
                          <Input
                            key={metric}
                            className={cx(muted && 'vm-costs__rate-muted')}
                            label={t(`ai.${metric}`)}
                            type="number"
                            min="0"
                            step="any"
                            required
                            value={rate[metric]}
                            onChange={(e) =>
                              updateRate(i, { [metric]: e.target.valueAsNumber || 0 })
                            }
                          />
                        );
                      })}
                      <Tooltip content={t('ai.remove')} placement="top" align="end">
                        <Button
                          className="vm-costs__remove"
                          variant="ghost"
                          size="sm"
                          icon={<Icon name="trash" size={16} />}
                          aria-label={t('ai.remove')}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              rates: draft.rates.filter((_, index) => index !== i),
                            })
                          }
                        />
                      </Tooltip>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="vm-costs__empty">
                <Icon name="list" size={28} />
                <p>{t('costsPage.noRates')}</p>
                {state.providers.length === 0 ? (
                  <a className="vm-aistudio__help" href={routeHref('ai')}>
                    {t('costsPage.connectFirst')}
                  </a>
                ) : null}
              </div>
            )}
          </Card>
        </fieldset>
      </form>

      <Card className="vm-costs__history">
        <div className="vm-costs__rates-head">
          <div className="vm-aistudio__card-title">
            <Icon name="calendar" size={18} />
            <h2>{t('ai.history')}</h2>
          </div>
          {historyProviders.length > 1 ? (
            <Select
              label={t('ai.provider')}
              className="vm-costs__history-filter"
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value)}
            >
              <option value="">{t('ai.all')}</option>
              {historyProviders.map((id) => (
                <option key={id} value={id}>
                  {providerName(id)}
                </option>
              ))}
            </Select>
          ) : null}
        </div>
        {filteredHistory.length ? (
          <div className="vm-ai-table">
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
                {filteredHistory.map((entry, i) => {
                  const vendor = providerVendor(entry.provider);
                  return (
                    <tr key={i}>
                      <td className="vm-mono vm-ai-table__id">
                        {new Date(entry.date).toLocaleString(i18n.language)}
                      </td>
                      <td>
                        <span className="vm-costs__provider">
                          {vendor ? <VendorBadge vendor={vendor} size="sm" /> : null}
                          {providerName(entry.provider)}
                        </span>
                      </td>
                      <td className="vm-mono">{entry.model}</td>
                      <td className="vm-mono vm-costs__num">{usd.format(entry.usd)}</td>
                      <td className="vm-mono vm-costs__num">
                        {vnd.format(entry.usd * state.budget.usdToVnd)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="vm-costs__empty">
            <Icon name="coins" size={28} />
            <p>{t('ai.noCosts')}</p>
          </div>
        )}
      </Card>
    </section>
  );
}
