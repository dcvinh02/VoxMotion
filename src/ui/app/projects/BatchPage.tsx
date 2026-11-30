import { AiAction } from '../ai/AiAction';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { providerGroups } from '@core/ai';
import type { AiState, CatalogItem } from '@core/ai';
import {
  batchInput,
  type BatchCommand,
  type BatchInput,
  type BatchQuote,
  type BatchState,
} from '@core/project/batch';
import { VIDEO_FORMAT_IDS } from '@core/project/formats';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Input } from '../../components/Input';
import { Switch } from '../../components/Switch';
import { ConfirmDialog } from '../../feedback/ConfirmDialog';
import { ProgressBar } from '../../feedback/ProgressBar';
import { routeHref } from '../routes';
import './BatchPage.css';

export function BatchPage({ api, mock }: { api: VoxMotionApi; mock: boolean }) {
  const { t, i18n } = useTranslation();
  const [rows, setRows] = useState('');
  const [common, setCommon] = useState<BatchInput['common']>(() => ({
    purpose: t('flow.purpose'),
    audience: t('flow.audience'),
    tone: t('flow.tone'),
    seconds: 18,
    format: '9:16',
    language: i18n.language.startsWith('vi') ? 'vi' : 'en',
    sources: [],
  }));
  const [auto, setAuto] = useState(false);
  const [provider, setProvider] = useState(mock ? 'mock' : '');
  const [voice, setVoice] = useState(mock ? 'demo-vi' : '');
  const [model, setModel] = useState(mock ? 'demo' : '');
  const [ceiling, setCeiling] = useState(mock ? '0' : '');
  const [providers, setProviders] = useState<AiState['providers']>([]);
  const [voices, setVoices] = useState<CatalogItem[]>([]);
  const [quote, setQuote] = useState<{ input: BatchInput; price: BatchQuote }>();
  const [state, setState] = useState<BatchState | null>(null);
  const [error, setError] = useState('');
  const items = state?.items ?? [];
  const done = items.filter(({ status }) => status === 'review' || status === 'voiceReady').length;
  const failed = items.filter(({ status }) => status === 'failed').length;
  const blocked = items.some(({ status }) => status === 'budget');
  const active = items.some(({ status }) => status === 'running' || status === 'queued');
  const money = (value: number) =>
    new Intl.NumberFormat(i18n.language, {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 6,
    }).format(value);
  useEffect(() => {
    let alive = true;
    async function refresh() {
      const reply = await api.batch({ action: 'list' });
      if (!alive) return;
      if (!reply.ok) setError(t(`ai.errors.${reply.error}`));
      else if (reply.data.kind === 'state') setState(reply.data.batch);
    }
    void refresh().catch(() => {});
    const timer = setInterval(() => void refresh().catch(() => {}), 800);
    void api.aiState().then(
      (reply) => {
        if (alive && reply.ok)
          setProviders(
            reply.data.providers.filter(
              (p) =>
                p.group !== 'tasks' && providerGroups.speech.some((vendor) => vendor === p.vendor),
            ),
          );
      },
      () => {},
    );
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [api, t]);

  async function request(command: BatchCommand) {
    setError('');
    try {
      const reply = await api.batch(command);
      if (!reply.ok) {
        setError(t(`ai.errors.${reply.error}`));
        return;
      }
      const data = reply.data;
      if (data.kind === 'state') setState(data.batch);
      if (data.kind === 'topics' && data.topics)
        setRows(data.topics.map((topic) => topic.replace(/\s+/g, ' ')).join('\n'));
      if (data.kind === 'quote' && command.action === 'quote')
        setQuote({ input: command.input, price: data.quote });
    } catch {
      setError(t('cut.invalid'));
    }
  }

  function estimate() {
    const form = batchInput.safeParse({
      topics: rows
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
      common,
      autoVoice: auto
        ? {
            choice: {
              provider,
              model,
              voice,
              language: common.language === 'vi' ? 'vi-VN' : 'en-US',
            },
            maxUsdPerVideo: ceiling.trim() ? Number(ceiling) : undefined,
          }
        : undefined,
    });
    if (!form.success) {
      setError(t('batch.invalid'));
      return;
    }
    void request({ action: 'quote', input: form.data });
  }

  return (
    <section className="vm-page vm-batch" data-testid="page-batch">
      <h1 className="vm-page__title">{t('nav.batch')}</h1>
      <Card className="vm-batch__card">
        <fieldset disabled={active || blocked} className="vm-batch__form">
          <label>
            {t('batch.topics')}
            <textarea rows={7} value={rows} onChange={(event) => setRows(event.target.value)} />
          </label>
          <Button onClick={() => void request({ action: 'import' })}>{t('batch.import')}</Button>
          <div className="vm-batch__fields">
            {(['purpose', 'audience', 'tone'] as const).map((key) => (
              <Input
                key={key}
                label={t(`batch.${key}`)}
                value={common[key]}
                onChange={(event) => setCommon({ ...common, [key]: event.target.value })}
              />
            ))}
            <Input
              type="number"
              min={6}
              max={7200}
              label={t('batch.seconds')}
              value={common.seconds || ''}
              onChange={(event) => setCommon({ ...common, seconds: Number(event.target.value) })}
            />
            <label>
              {t('batch.format')}
              <select
                value={common.format}
                onChange={(event) =>
                  setCommon({
                    ...common,
                    format: event.target.value as BatchInput['common']['format'],
                  })
                }
              >
                {VIDEO_FORMAT_IDS.map((id) => (
                  <option key={id}>{id}</option>
                ))}
              </select>
            </label>
            <label>
              {t('social.language')}
              <select
                value={common.language}
                onChange={(event) =>
                  setCommon({ ...common, language: event.target.value === 'en' ? 'en' : 'vi' })
                }
              >
                <option value="vi">{t('social.vi')}</option>
                <option value="en">{t('social.en')}</option>
              </select>
            </label>
          </div>
          <Switch label={t('batch.auto')} checked={auto} onChange={setAuto} />
          {auto && (
            <>
              <p>{t('batch.voiceWarning')}</p>
              <div className="vm-batch__fields">
                <label>
                  {t('batch.provider')}
                  <select
                    value={provider}
                    onChange={(event) => {
                      setProvider(event.target.value);
                      setVoices([]);
                      setVoice(event.target.value === 'mock' ? 'demo-vi' : '');
                      setModel(event.target.value === 'mock' ? 'demo' : '');
                    }}
                  >
                    <option value="">{t('batch.choose')}</option>
                    {mock && <option value="mock">{t('batch.mock')}</option>}
                    {providers.map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <Input
                  label={t('batch.model')}
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                />
                <Input
                  label={t('batch.voice')}
                  value={voice}
                  list="batch-voices"
                  onChange={(event) => setVoice(event.target.value)}
                />
                <datalist id="batch-voices">
                  {voices.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </datalist>
                <Input
                  label={t('batch.ceiling')}
                  type="number"
                  min="0"
                  step="any"
                  value={ceiling}
                  onChange={(event) => setCeiling(event.target.value)}
                />
              </div>
              <Button
                disabled={!provider || provider === 'mock'}
                onClick={() => {
                  setError('');
                  void api.aiList(provider, 'voices').then(
                    (reply) => {
                      if (reply.ok) setVoices(reply.data);
                      else setError(t(`ai.errors.${reply.error}`));
                    },
                    () => setError(t('cut.invalid')),
                  );
                }}
              >
                {t('batch.loadVoices')}
              </Button>
            </>
          )}
          <AiAction job="script" variant="primary" onClick={estimate}>
            {t('batch.estimate')}
          </AiAction>
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </Card>
      {state && (
        <Card className="vm-batch__card">
          <h2>{t('batch.report')}</h2>
          <p>
            {t('batch.totals', {
              done,
              failed,
              total: items.length,
              cost: money(items.reduce((sum, item) => sum + item.actualUsd, 0)),
            })}
          </p>
          <ProgressBar label={t('batch.report')} value={(done + failed) / items.length} />
          {blocked && (
            <Button onClick={() => void request({ action: 'resume' })}>{t('batch.resume')}</Button>
          )}
          <ol className="vm-batch__items">
            {items.map((item) => (
              <li key={item.id}>
                <strong>{item.topic}</strong>
                <span>{t(`batch.status.${item.status}`)}</span>
                {item.error && <span>{t(`ai.errors.${item.error}`)}</span>}
                <span>{money(item.actualUsd)}</span>
                {item.file && item.status !== 'running' && (
                  <a
                    href={routeHref('projects')}
                    onClick={() => {
                      localStorage.setItem('flow-file', item.file!);
                      localStorage.setItem(
                        'flow-step:' + item.file,
                        item.status === 'voiceReady' ? '4' : '1',
                      );
                    }}
                  >
                    {t('batch.open')}
                  </a>
                )}
              </li>
            ))}
          </ol>
        </Card>
      )}
      {quote && (
        <ConfirmDialog
          open
          title={t('batch.confirm')}
          consequence={
            t('batch.quote', {
              script: money(quote.price.scriptUsd),
              voice: money(quote.price.voiceUsd),
              total: money(quote.price.totalUsd),
              remaining: money(quote.price.remainingUsd),
            }) + (quote.input.autoVoice ? ' ' + t('batch.voiceWarning') : '')
          }
          confirmLabel={quote.price.withinBudget ? t('batch.start') : t('confirm.cancel')}
          reversible={false}
          undoText={t(quote.price.withinBudget ? 'batch.irreversible' : 'ai.errors.budget')}
          tone="default"
          onCancel={() => setQuote(undefined)}
          onConfirm={() => {
            setQuote(undefined);
            if (quote.price.withinBudget)
              void request({
                action: 'start',
                input: quote.input,
                approvedUsd: quote.price.totalUsd,
              });
          }}
        />
      )}
    </section>
  );
}
