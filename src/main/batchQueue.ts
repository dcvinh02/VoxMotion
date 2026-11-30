import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import {
  batchInput,
  type BatchInput,
  type BatchItem,
  type BatchQuote,
  type BatchState,
} from '@core/project/batch';
import { ProviderError } from '../providers';
import { atomicProjectFile } from './projectWorkspace';

type Operations = {
  quoteScript: (input: BatchInput, topic: string) => number;
  remaining: () => number;
  checkVoice: (voice: NonNullable<BatchInput['autoVoice']>) => void;
  run: (
    batch: BatchState,
    item: BatchItem,
    scriptLimit: number,
    checkpoint: () => void,
  ) => Promise<void>;
};

export class BatchQueue {
  private batch: BatchState | null = null;
  private unreadable = false;
  private active = false;

  constructor(
    private file: string,
    private operations: Operations,
  ) {
    try {
      if (!existsSync(file)) return;
      const stored = JSON.parse(readFileSync(file, 'utf8')) as BatchState;
      batchInput.parse(stored.input);
      if (
        stored.items.length !== stored.input.topics.length ||
        stored.scriptLimits.length !== stored.items.length
      )
        throw new ProviderError('storage');
      this.batch = stored;
    } catch {
      this.unreadable = true;
    }
  }

  state() {
    if (this.unreadable) throw new ProviderError('storage');
    return this.batch;
  }

  relocate(file: string) {
    this.file = file;
  }

  hasWork() {
    return this.active;
  }

  private save = () => atomicProjectFile(this.file, this.batch);

  private estimate(input: BatchInput) {
    if (input.autoVoice) this.operations.checkVoice(input.autoVoice);
    const limits = input.topics.map((topic) => this.operations.quoteScript(input, topic));
    const scriptUsd = limits.reduce((sum, usd) => sum + usd, 0);
    const voiceUsd = (input.autoVoice?.maxUsdPerVideo ?? 0) * input.topics.length;
    const totalUsd = scriptUsd + voiceUsd;
    const remainingUsd = this.operations.remaining();
    const quote: BatchQuote = {
      scriptUsd,
      voiceUsd,
      totalUsd,
      remainingUsd,
      withinBudget: totalUsd <= remainingUsd,
    };
    return { limits, quote };
  }

  quote(input: BatchInput) {
    return this.estimate(input).quote;
  }

  start(input: BatchInput, approvedUsd: number) {
    if (this.unreadable) throw new ProviderError('storage');
    if (
      this.active ||
      this.batch?.items.some(
        (item) => item.status === 'budget' || item.status === 'queued' || item.status === 'running',
      )
    )
      throw new ProviderError('invalid');
    const { limits, quote } = this.estimate(input);
    if (quote.totalUsd > approvedUsd) throw new ProviderError('price');
    if (!quote.withinBudget) throw new ProviderError('budget');
    const next: BatchState = {
      input,
      createdAt: new Date().toISOString(),
      scriptLimits: limits,
      items: input.topics.map((topic) => ({
        id: randomUUID(),
        topic,
        status: 'queued',
        scriptUsd: 0,
        actualUsd: 0,
      })),
    };
    atomicProjectFile(this.file, next);
    this.batch = next;
    return this.restart();
  }

  resume() {
    if (this.active || !this.batch) return Promise.resolve();
    const blocked = this.batch.items.find((item) => item.status === 'budget');
    if (blocked) blocked.status = 'queued';
    return this.restart();
  }

  async restart() {
    const batch = this.batch;
    if (this.active || !batch || batch.items.some((item) => item.status === 'budget')) return;
    this.active = true;
    try {
      for (const [index, item] of batch.items.entries()) {
        if (item.status !== 'queued' && item.status !== 'running') continue;
        item.status = 'running';
        delete item.error;
        this.save();
        try {
          await this.operations.run(batch, item, batch.scriptLimits[index]!, this.save);
          item.status = batch.input.autoVoice ? 'voiceReady' : 'review';
        } catch (error) {
          item.error = error instanceof ProviderError ? error.code : 'response';
          if (item.error === 'budget') item.status = 'budget';
          else if (item.error === 'unsupportedClaims' && item.file) item.status = 'review';
          else item.status = 'failed';
        }
        this.save();
        if (item.status === 'budget') break;
      }
    } finally {
      this.active = false;
    }
  }
}
