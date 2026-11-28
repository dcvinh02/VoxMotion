import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { AiService, aiResult } from './ai-service';
import { mockAdapters } from './dev/providerMock';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'vox-ai-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const config = { id: 'a206173a-bc73-45aa-9a6b-1c677b759a29', name: 'Fixture', vendor: 'openai' };
const key = 'fixture-super-secret';
const vault = {
  available: () => true,
  encrypt: vi.fn(() => Buffer.from('encrypted-fixture')),
  decrypt: vi.fn(() => key),
};

it('stores only encrypted keys and never switches to mock in normal mode', async () => {
  const path = join(dir, 'ai.json');
  const network = vi.fn<typeof fetch>();
  const service = new AiService(path, vault, undefined, network);
  service.save(config);
  expect(await aiResult(() => service.list(config.id, 'models'))).toEqual({
    ok: false,
    error: 'missingKey',
  });
  expect(network).not.toHaveBeenCalled();
  expect(JSON.stringify(service.save({ ...config, key }))).not.toContain(key);
  expect(vault.encrypt).toHaveBeenCalledWith(key);
  expect(readFileSync(path, 'utf8')).not.toContain(key);
  expect(new AiService(path, vault).state().providers[0]?.hasKey).toBe(true);
  expect(() =>
    service.save({ ...config, vendor: 'compatible', endpoint: 'https://new.example/v1' }),
  ).toThrow('changedDestination');
  service.save({ ...config, key: '' });
  expect(service.state().providers[0]?.hasKey).toBe(false);
});

it('caches successful catalogs, refreshes explicitly, and drops failures', async () => {
  const network = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ error: {} }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ data: [{ id: 'one' }] }))
    .mockResolvedValueOnce(Response.json({ data: [{ id: 'two' }] }));
  const service = new AiService(join(dir, 'ai.json'), vault, undefined, network);
  service.save({ ...config, key });
  await expect(service.list(config.id, 'models')).rejects.toThrow('response');
  await expect(service.list(config.id, 'models')).resolves.toMatchObject([{ id: 'one' }]);
  await expect(service.list(config.id, 'models')).resolves.toMatchObject([{ id: 'one' }]);
  await expect(service.list(config.id, 'models', true)).resolves.toMatchObject([{ id: 'two' }]);
  expect(network).toHaveBeenCalledTimes(3);
});

it('reserves concurrent costs, records metered usage and blocks at the cap', async () => {
  const price = {
    usdToVnd: 25000,
    limitUsd: 0.1,
    rates: [{ provider: config.id, model: 'one', input: 0, output: 10000, chars: 0 }],
  };
  let reply: (response: Response) => void = () => {};
  const network = vi.fn<typeof fetch>().mockImplementation(
    () =>
      new Promise((resolve) => {
        reply = resolve;
      }),
  );
  const path = join(dir, 'ai.json');
  const audit = vi.fn();
  const service = new AiService(path, vault, undefined, network, audit);
  service.save({ ...config, key });
  service.budget(price);
  const pending = service.generate(config.id, { model: 'one', prompt: 'Test', maxTokens: 10 }, 4);
  await expect(
    service.generate(config.id, { model: 'one', prompt: 'Test', maxTokens: 1 }, 4),
  ).rejects.toThrow('budget');
  reply(
    Response.json({ choices: [{ message: { content: 'ok' } }], usage: { completion_tokens: 10 } }),
  );
  await pending;
  expect(new AiService(path, vault).state().spent).toBe(0.1);
  await expect(
    service.generate(config.id, { model: 'one', prompt: 'Test', maxTokens: 1 }, 4),
  ).rejects.toThrow('budget');
  expect(network).toHaveBeenCalledTimes(1);
  expect(audit).toHaveBeenCalledWith(
    expect.objectContaining({ level: 'warn', message: expect.stringContaining('80%') }),
  );
  expect(JSON.stringify(audit.mock.calls)).not.toContain(key);
});

it('allows realistic mock text, SVG and timed narration only through the injected dev adapter', async () => {
  const network = vi.fn<typeof fetch>();
  const service = new AiService(join(dir, 'ai.json'), vault, mockAdapters, network);
  service.save(config);
  const request = { model: 'demo-editorial', prompt: 'script', maxTokens: 30 };
  expect(
    JSON.parse((await service.generate(config.id, { ...request, schema: {} }, 10)).text).scenes,
  ).toHaveLength(1);
  expect(
    (await service.generate(config.id, { ...request, prompt: 'Draw SVG' }, 10)).text,
  ).toContain('part-trunk-1');
  const audio = await service.synthesize(config.id, {
    model: 'demo',
    voice: 'demo-vi',
    text: 'demo',
    language: 'vi',
  });
  expect(audio.audio.length).toBeGreaterThan(1000);
  expect(audio.words?.every((word) => word.endMs > word.startMs)).toBe(true);
  expect(service.state().spent).toBe(0);
  expect(network).not.toHaveBeenCalled();
});

it('saves a verified key, reuses it after reopening, and never forwards it to a changed endpoint', async () => {
  const network = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ data: [] }));
  const path = join(dir, 'ai.json');
  const service = new AiService(path, vault, mockAdapters, network);
  const original = { ...config, vendor: 'compatible', endpoint: 'https://first.example/v1' };
  await expect(service.check({ ...original, key })).resolves.toMatchObject({
    latencyMs: expect.any(Number),
  });
  expect(service.state().providers).toEqual([]);
  await expect(service.check({ ...original, key }, true)).resolves.toMatchObject({
    state: { providers: [{ hasKey: true }] },
  });
  const reopened = new AiService(path, vault, undefined, network);
  for (let i = 0; i < 2; i++)
    await expect(reopened.check(original)).resolves.toMatchObject({
      latencyMs: expect.any(Number),
    });
  await expect(
    reopened.check({ ...original, endpoint: 'https://second.example/v1' }),
  ).rejects.toThrow('changedDestination');
  for (const [, request] of network.mock.calls)
    expect(request?.headers).toMatchObject({ authorization: `Bearer ${key}` });
  expect(network).toHaveBeenCalledTimes(4);
  expect(readFileSync(path, 'utf8')).not.toContain(key);
});
