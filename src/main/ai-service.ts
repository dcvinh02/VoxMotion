import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import type { LogInput } from '../logging/events';
import {
  budgetSchema,
  providerSchema,
  providerGroups,
  routingSchema,
  saveProviderSchema,
  type AiResult,
  type AiState,
  type CatalogItem,
  type Routing,
} from '../core/ai';
import {
  createProvider,
  providerEndpoint,
  ProviderError,
  type LLMProvider,
  type TTSProvider,
  type Usage,
} from '../providers';

export type MockAdapters = { llm: LLMProvider; tts: TTSProvider };
type Vault = {
  available(): boolean;
  encrypt(value: string): Buffer;
  decrypt(value: Buffer): string;
};
const historySchema = z.object({
  provider: z.string(),
  model: z.string(),
  artworkId: z.string().uuid().optional(),
  usd: z.number().nonnegative(),
  date: z.iso.datetime(),
});
const storeSchema = z.object({
  providers: z.array(providerSchema.extend({ secret: z.string().optional() })),
  routes: routingSchema,
  budget: budgetSchema,
  history: z.array(historySchema),
});
const month = () => new Date().toISOString().slice(0, 7);

export class AiService {
  private readonly cache = new Map<string, Promise<CatalogItem[]>>();
  private data: z.infer<typeof storeSchema>;
  private reserved = 0;

  constructor(
    private readonly path: string,
    private readonly vault: Vault,
    private readonly mock?: MockAdapters,
    private readonly fetcher = fetch,
    private readonly log?: (entry: LogInput) => void,
  ) {
    try {
      this.data = storeSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new ProviderError('storage');
      this.data = {
        providers: [],
        routes: {},
        budget: { usdToVnd: 25000, limitUsd: 0, rates: [] },
        history: [],
      };
    }
  }

  private persist(next: typeof this.data) {
    try {
      mkdirSync(dirname(this.path), { recursive: true });
      writeFileSync(this.path + '.tmp', JSON.stringify(next), { mode: 0o600 });
      renameSync(this.path + '.tmp', this.path);
      this.data = next;
    } catch {
      throw new ProviderError('storage');
    }
  }

  private spent() {
    return this.data.history
      .filter((v) => v.date.startsWith(month()))
      .reduce((sum, v) => sum + v.usd, 0);
  }

  state(): AiState {
    const { providers, routes, budget, history } = this.data;
    return {
      providers: providers.map(({ secret, ...provider }) => ({
        ...provider,
        hasKey: Boolean(secret),
      })),
      routes,
      budget,
      history: history.slice(-200),
      spent: this.spent(),
    };
  }

  private parseProvider(raw: unknown) {
    const result = saveProviderSchema.safeParse(raw);
    if (result.success) return result.data;
    if (result.error.issues.some((issue) => issue.path[0] === 'key'))
      throw new ProviderError('credentialFormat');
    throw new ProviderError('invalid');
  }

  save(raw: unknown) {
    const { key, ...provider } = this.parseProvider(raw);
    providerEndpoint(provider);
    if (provider.group && !providerGroups[provider.group].some((v) => v === provider.vendor))
      throw new ProviderError('invalid');
    const old = this.data.providers.find((v) => v.id === provider.id);
    if (
      old &&
      !key &&
      key !== '' &&
      (old.vendor !== provider.vendor || providerEndpoint(old) !== providerEndpoint(provider)) &&
      old.secret
    )
      throw new ProviderError('changedDestination');
    let secret = key === undefined ? old?.secret : undefined;
    if (key) {
      try {
        if (!this.vault.available()) throw new Error();
        secret = this.vault.encrypt(key).toString('base64');
      } catch {
        throw new ProviderError('storage');
      }
    }
    this.persist({
      ...this.data,
      providers: [
        ...this.data.providers.filter((v) => v.id !== provider.id),
        { ...provider, secret },
      ],
    });
    for (const kind of ['models', 'voices']) this.cache.delete(provider.id + kind);
    return this.state();
  }

  route(raw: unknown) {
    const routes = routingSchema.parse(raw);
    for (const { provider } of Object.values(routes)) {
      const config = this.config(provider);
      if (config.group === 'speech' || !providerGroups.tasks.some((v) => v === config.vendor))
        throw new ProviderError('invalid');
    }
    this.persist({ ...this.data, routes });
    return this.state();
  }

  budget(raw: unknown) {
    const budget = budgetSchema.parse(raw);
    const distinct = new Set(budget.rates.map((v) => JSON.stringify([v.provider, v.model])));
    if (distinct.size !== budget.rates.length) throw new ProviderError('invalid');
    this.persist({ ...this.data, budget });
    return this.state();
  }

  private config(id: unknown) {
    const valid = z.uuid().parse(id);
    const config = this.data.providers.find((v) => v.id === valid);
    if (!config) throw new ProviderError('invalid');
    return config;
  }

  private adapters(id: unknown) {
    const { secret, ...config } = this.config(id);
    if (this.mock) return { ...this.mock, check: async () => {} };
    const key = this.decrypt(secret);
    if (!key && config.vendor !== 'local' && config.vendor !== 'compatible')
      throw new ProviderError('missingKey');
    return createProvider(config, key, this.fetcher);
  }

  private decrypt(secret?: string) {
    if (!secret) return undefined;
    try {
      if (!this.vault.available()) throw new Error();
      return this.vault.decrypt(Buffer.from(secret, 'base64'));
    } catch {
      throw new ProviderError('storage');
    }
  }

  list(id: unknown, kind: unknown, refresh: unknown = false) {
    const provider = this.config(id);
    const type = z.enum(['models', 'voices']).parse(kind);
    const refreshList = z.boolean().parse(refresh);
    const key = provider.id + type;
    const cached = this.cache.get(key);
    if (cached && !refreshList) return cached;
    const adapters = this.adapters(id);
    const lookup =
      type === 'models'
        ? (adapters.llm?.listModels() ?? adapters.tts?.listModels?.())
        : adapters.tts?.listVoices();
    if (!lookup) throw new ProviderError('invalid');
    this.cache.set(key, lookup);
    void lookup.catch(() => {
      if (this.cache.get(key) === lookup) this.cache.delete(key);
    });
    return lookup;
  }

  async check(raw: unknown, saveRaw: unknown = false) {
    const save = z.boolean().parse(saveRaw);
    const { key, ...config } = this.parseProvider(raw);
    const endpoint = providerEndpoint(config);
    const saved = this.data.providers.find((v) => v.id === config.id);
    const sameDestination = saved?.vendor === config.vendor && providerEndpoint(saved) === endpoint;
    if (saved?.secret && key === undefined && !sameDestination)
      throw new ProviderError('changedDestination');
    const credential = key ?? (sameDestination ? this.decrypt(saved.secret) : undefined);
    const started = performance.now();
    const warning = await createProvider(config, credential || undefined, this.fetcher).check();
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    const state = save ? this.save(raw) : undefined;
    return { latencyMs, warning, state };
  }

  quote(provider: string, model: string, usage: Usage) {
    if (this.mock || this.config(provider).vendor === 'local') return 0;
    const rate = this.data.budget.rates.find((v) => v.provider === provider && v.model === model);
    if (!rate) throw new ProviderError('price');
    return (
      ((usage.input ?? 0) * rate.input +
        (usage.output ?? 0) * rate.output +
        (usage.chars ?? 0) * rate.chars) /
      1e6
    );
  }

  private async run<T extends { usage: Usage }>(
    provider: string,
    model: string,
    maximum: Usage,
    invoke: () => Promise<T>,
    artworkId?: string,
  ) {
    const started = Date.now();
    const data = { provider, model };
    const estimate = this.quote(provider, model, maximum);
    const limit = this.data.budget.limitUsd;
    if (
      estimate > 0 &&
      (this.spent() + this.reserved >= limit || this.spent() + this.reserved + estimate > limit)
    ) {
      this.log?.({
        category: 'ai',
        level: 'warn',
        message: 'Monthly AI spending cap blocked request',
        data,
      });
      throw new ProviderError('budget');
    }
    // Capture the rates charged at dispatch even if settings change while the request runs.
    const input = this.quote(provider, model, { input: 1 });
    const output = this.quote(provider, model, { output: 1 });
    const chars = this.quote(provider, model, { chars: 1 });
    this.reserved += estimate;
    try {
      const result = await invoke();
      const usd =
        (result.usage.input ?? maximum.input ?? 0) * input +
        (result.usage.output ?? maximum.output ?? 0) * output +
        (result.usage.chars ?? maximum.chars ?? 0) * chars;
      this.persist({
        ...this.data,
        history: [
          ...this.data.history,
          { provider, model, usd, artworkId, date: new Date().toISOString() },
        ],
      });
      this.log?.({
        category: 'ai',
        message: 'AI request completed',
        data,
        durationMs: Date.now() - started,
        costUsd: usd,
      });
      if (usd > 0 && this.spent() >= limit * 0.8 && this.spent() - usd < limit * 0.8)
        this.log?.({
          category: 'ai',
          level: 'warn',
          message: 'AI spending reached 80% of the monthly cap',
        });
      return result;
    } catch (error) {
      this.log?.({
        category: 'ai',
        level: 'warn',
        message: 'AI request failed',
        data: { ...data, reason: error instanceof ProviderError ? error.code : 'response' },
        durationMs: Date.now() - started,
      });
      throw error;
    } finally {
      this.reserved -= estimate;
    }
  }

  generate(
    provider: string,
    request: Parameters<LLMProvider['generate']>[0],
    maxInputTokens: number,
    artworkId?: string,
  ) {
    if (request.signal?.aborted) throw new ProviderError('cancelled');
    const llm = this.adapters(provider).llm;
    if (!llm) throw new ProviderError('invalid');
    return this.run(
      provider,
      request.model,
      { input: maxInputTokens, output: request.maxTokens },
      () => llm.generate(request),
      artworkId,
    );
  }

  quoteScript(maxInputTokens: number, maxTokens: number, job: keyof Routing = 'script') {
    const route = this.data.routes[job];
    if (!route && !this.mock) throw new ProviderError('missingKey');
    return {
      usd: route
        ? this.quote(route.provider, route.model, { input: maxInputTokens, output: maxTokens })
        : 0,
      vnd: route
        ? this.quote(route.provider, route.model, { input: maxInputTokens, output: maxTokens }) *
          this.data.budget.usdToVnd
        : 0,
    };
  }

  generateFor(
    job: keyof Routing,
    request: Omit<Parameters<LLMProvider['generate']>[0], 'model'>,
    maxInputTokens: number,
    artworkId?: string,
  ) {
    const route = this.data.routes[job];
    if (!route && this.mock) {
      const { llm } = this.mock;
      return this.run(
        'mock',
        'demo-editorial',
        {},
        () => llm.generate({ ...request, model: 'demo-editorial' }),
        artworkId,
      );
    }
    if (!route) throw new ProviderError('missingKey');
    return this.generate(
      route.provider,
      { ...request, model: route.model },
      maxInputTokens,
      artworkId,
    );
  }

  quoteSpeech(provider: string, model: string, chars: number) {
    const adapters = this.speechAdapter(provider);
    if (!adapters) throw new ProviderError('invalid');
    return this.quote(provider, model, { chars });
  }

  private speechAdapter(provider: string) {
    if (provider === 'mock' && this.mock) return this.mock.tts;
    return this.adapters(provider).tts;
  }

  synthesize(provider: string, request: Parameters<TTSProvider['synthesize']>[0]) {
    const tts = this.speechAdapter(provider);
    if (!tts) throw new ProviderError('invalid');
    return this.run(provider, request.model, { chars: [...request.text].length }, () =>
      tts.synthesize(request),
    );
  }

  generateImageFor(
    prompt: string,
    artworkId?: string,
    size: '1024x1024' | '1536x1024' | '1024x1536' = '1024x1024',
  ): Promise<{ png: Buffer; usage: Usage }> {
    const route = this.data.routes.draw ?? this.data.routes.script;
    if (!route && this.mock) {
      const tinyPng = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      );
      return Promise.resolve({ png: tinyPng, usage: {} });
    }
    if (!route) throw new ProviderError('missingKey');
    const adapter = this.adapters(route.provider).llm;
    if (!adapter?.generateImage) throw new ProviderError('invalid');
    const providerConfig = this.config(route.provider);
    const model =
      providerConfig.vendor === 'openai'
        ? this.data.budget.rates.some(
            (r) => r.provider === route.provider && r.model === 'gpt-image-1',
          )
          ? 'gpt-image-1'
          : route.model
        : route.model;
    const imageModel = providerConfig.vendor === 'openai' ? 'gpt-image-1' : route.model;
    return this.run(
      route.provider,
      model,
      { input: 1000, output: 4000 },
      () => adapter.generateImage!({ model: imageModel, prompt, size }),
      artworkId,
    );
  }
}

export async function aiResult<T>(fn: () => T | Promise<T>): Promise<AiResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    return { ok: false, error: error instanceof ProviderError ? error.code : 'invalid' };
  }
}
