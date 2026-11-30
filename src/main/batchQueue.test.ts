import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { batchInput } from '@core/project/batch';
import { ProviderError } from '../providers';
import { BatchQueue } from './batchQueue';

const input = batchInput.parse({
  topics: Array.from({ length: 10 }, (_, i) => `Topic ${i + 1}`),
  common: {
    purpose: 'Explain',
    audience: 'Readers',
    tone: 'Clear',
    seconds: 18,
    language: 'en',
    sources: [],
  },
});
const roots: string[] = [];
const queueFile = () => {
  const root = mkdtempSync(join(tmpdir(), 'vox-batch-'));
  roots.push(root);
  return join(root, 'batch.json');
};
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));
const defaults = { remaining: () => 20, quoteScript: () => 1, checkVoice: () => {} };

describe('batch queue', () => {
  it('continues the ten topics after failures 3 and 7 and reports money already charged', async () => {
    const file = queueFile();
    const queue = new BatchQueue(file, {
      ...defaults,
      async run(_batch, item) {
        item.actualUsd = 0.25;
        if (item.topic === 'Topic 3' || item.topic === 'Topic 7')
          throw new ProviderError('network');
      },
    });
    expect(queue.quote(input)).toMatchObject({ totalUsd: 10, withinBudget: true });
    expect(() => queue.start(input, 9)).toThrow(new ProviderError('price'));
    await queue.start(input, 10);
    const items = queue.state()!.items;
    expect(items.filter((item) => item.status === 'review')).toHaveLength(8);
    expect(
      items.filter((item) => item.status === 'failed').map(({ topic, error }) => [topic, error]),
    ).toEqual([
      ['Topic 3', 'network'],
      ['Topic 7', 'network'],
    ]);
    expect(items.reduce((sum, item) => sum + item.actualUsd, 0)).toBe(2.5);
  });

  it('blocks an unaffordable start and pauses at a monthly limit reached in mid-run', async () => {
    const file = queueFile();
    let remaining = 9;
    const run = vi.fn(async (_batch, item) => {
      if (remaining < 1) throw new ProviderError('budget');
      item.actualUsd = 1;
      remaining -= 1;
      if (item.topic === 'Topic 4') remaining = 0;
    });
    const ops = { ...defaults, remaining: () => remaining, run };
    const queue = new BatchQueue(file, ops);
    expect(() => queue.start(input, 10)).toThrow(new ProviderError('budget'));
    expect(run).not.toHaveBeenCalled();
    remaining = 20;
    await queue.start(input, 10);
    expect(queue.state()!.items.map((item) => item.status)).toEqual([
      'review',
      'review',
      'review',
      'review',
      'budget',
      'queued',
      'queued',
      'queued',
      'queued',
      'queued',
    ]);
    const reopened = new BatchQueue(file, ops);
    await reopened.restart();
    expect(run).toHaveBeenCalledTimes(5);
    remaining = 10;
    await reopened.resume();
    expect(reopened.state()!.items.every((item) => item.status === 'review')).toBe(true);
    expect(run).toHaveBeenCalledTimes(11);
  });

  it('reopens at the interrupted item with its stable ID and charge checkpoint', async () => {
    const file = queueFile();
    const first = new BatchQueue(file, {
      ...defaults,
      async run(_batch, item, _limit, checkpoint) {
        if (item.topic !== 'Topic 2') return;
        item.actualUsd = 0.25;
        checkpoint();
        await new Promise(() => {});
      },
    });
    void first.start(input, 10);
    await vi.waitFor(() => expect(first.state()!.items[1]!.actualUsd).toBe(0.25));
    const run = vi.fn(async () => {});
    const reopened = new BatchQueue(file, { ...defaults, run });
    const interrupted = reopened.state()!.items[1]!;
    expect(interrupted).toMatchObject({ status: 'running', actualUsd: 0.25 });
    await reopened.restart();
    expect(run).toHaveBeenCalledTimes(9);
    expect(run.mock.calls[0]).toEqual([reopened.state(), interrupted, 1, expect.any(Function)]);
    expect(reopened.state()!.items[1]!.id).toBe(first.state()!.items[1]!.id);
  });
});
