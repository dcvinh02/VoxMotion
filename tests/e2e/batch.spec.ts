import { createHash } from 'node:crypto';
import { encodeWav } from '../../src/audio/wav';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { BatchState } from '../../src/core/project/batch';
import { dataFolderOf, launchApp, makeDataDir, stubOpenDialog } from './helpers';

test('imports a batch, survives a killed app, pauses for budget and isolates failures 3 and 7', async () => {
  const home = makeDataDir();
  const provider = '381ead81-79fa-4636-893d-3173b3d3ea4f';
  const budget = {
    usdToVnd: 25000,
    limitUsd: 2000,
    rates: [{ provider, model: 'fixture', input: 1000, output: 0, chars: 0 }],
  };
  const calls: string[] = [];
  let held: ServerResponse | undefined;
  function reply(response: ServerResponse, topic: string) {
    if (['Topic 3', 'Topic 7'].includes(topic)) {
      response.writeHead(500, { 'content-type': 'application/json' }).end('{}');
      return;
    }
    const scene = {
      title: 'Shade',
      narration: 'Trees bring shade to the street.',
      onScreen: 'Street trees',
      seconds: 3,
      textStyle: 'ink',
      effects: [],
      cues: [],
      requests: [],
      claims: [],
    };
    response.writeHead(200, { 'content-type': 'application/json' }).end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                title: topic,
                scenes: [
                  { ...scene, template: 'hook' },
                  { ...scene, template: 'closing' },
                ],
              }),
            },
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 12 },
      }),
    );
  }
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const part of request) body += part;
    const prompt = JSON.parse(body).messages[0].content;
    const { topic } = JSON.parse(prompt.split('\nSCRIPT_BRIEF_JSON\n')[1]).brief;
    if ((topic === 'Topic 2' || topic === 'Topic 5') && !calls.includes(topic)) held = response;
    else reply(response, topic);
    calls.push(topic);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Fixture server has no port');
  let app: Awaited<ReturnType<typeof launchApp>> | undefined;
  try {
    const file = join(home.dir, 'topics.csv');
    writeFileSync(
      file,
      'Topic\n' + Array.from({ length: 10 }, (_, i) => `Topic ${i + 1}`).join('\n'),
    );
    app = await launchApp(home.dir, 'en');
    const page = app.page;
    await page.evaluate(
      async ({ endpoint, provider, budget }) => {
        const api = window.voxmotion;
        for (const output of [
          await api.aiSave({ id: provider, name: 'Fixture', vendor: 'compatible', endpoint }),
          await api.aiRoute({ script: { provider, model: 'fixture' } }),
          await api.aiBudget(budget),
        ])
          if (!output.ok) throw new Error(output.error);
      },
      { endpoint: `http://127.0.0.1:${address.port}`, provider, budget },
    );
    await stubOpenDialog(app.app, file);
    await page.getByTestId('nav-batch').click();
    await page.getByRole('button', { name: 'Import CSV or Excel' }).click();
    await expect(page.getByLabel('Topics, one per line')).toHaveValue(/Topic 10/);
    await page.getByLabel('Duration in seconds').fill('6');
    await page.getByRole('button', { name: 'Estimate total cost' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Start batch' }).click();
    await expect.poll(() => calls.at(-1)).toBe('Topic 2');
    const stateFile = join(dataFolderOf(home.dir), 'batch.json');
    const state = (): BatchState => JSON.parse(readFileSync(stateFile, 'utf8'));
    const firstProject = state().items[0]!.file;
    expect(firstProject).toBeTruthy();
    const closed = once(app.app.process(), 'exit');
    app.app.process().kill('SIGKILL');
    await closed;
    held?.destroy();
    app = await launchApp(home.dir, 'en');
    await app.page.getByTestId('nav-batch').click();
    await expect.poll(() => calls.at(-1)).toBe('Topic 5');
    expect(
      await app.page.evaluate((input) => window.voxmotion.aiBudget(input), {
        ...budget,
        limitUsd: 0.03,
      }),
    ).toMatchObject({ ok: true });
    reply(held!, 'Topic 5');
    await expect(app.page.getByText('Paused at monthly limit')).toBeVisible();
    expect(calls).not.toContain('Topic 6');
    expect(
      await app.page.evaluate((input) => window.voxmotion.aiBudget(input), budget),
    ).toMatchObject({ ok: true });
    await app.page.getByRole('button', { name: 'Resume after updating budget' }).click();
    await expect(app.page.getByText(/Completed 8 of 10.*Failed 2.*\$0.08/)).toBeVisible();
    expect(calls.filter((topic) => topic === 'Topic 1')).toHaveLength(1);
    expect(state().items[0]!.file).toBe(firstProject);
    expect(
      state()
        .items.filter((item) => item.status === 'failed')
        .map(({ topic }) => topic),
    ).toEqual(['Topic 3', 'Topic 7']);
    await app.page.getByRole('link', { name: 'Open project' }).first().click();
    await expect(app.page.getByTestId('flow-step-1')).toHaveAttribute('aria-current', 'step');

    const narration = 'Trees bring shade to the street.';
    const choice = {
      provider: 'a73580c0-2383-4881-9642-3aba1158ab29',
      model: 'test-voice',
      voice: 'narrator',
      language: 'en-US',
    };
    expect(
      await app.page.evaluate(
        ({ provider, endpoint }) =>
          window.voxmotion.aiSave({
            id: provider,
            name: 'Offline voice fixture',
            vendor: 'local',
            group: 'speech',
            endpoint,
          }),
        { provider: choice.provider, endpoint: `http://127.0.0.1:${address.port}` },
      ),
    ).toMatchObject({ ok: true });
    const cache = join(dataFolderOf(home.dir), 'cache', 'voice');
    mkdirSync(cache, { recursive: true });
    const hash = createHash('sha256')
      .update(
        JSON.stringify([narration, choice.provider, choice.model, choice.voice, choice.language]),
      )
      .digest('hex');
    writeFileSync(
      join(cache, hash + '.json'),
      JSON.stringify({
        format: 'wav',
        audio: encodeWav(new Float32Array(48000), { channels: 1 }).toString('base64'),
        words: narration
          .split(' ')
          .map((word, i) => ({ text: word, startMs: i * 100, endMs: (i + 1) * 100 })),
      }),
    );
    await app.page.getByTestId('nav-batch').click();
    await app.page.getByLabel('Topics, one per line').fill('Automatic approval');
    await app.page.getByLabel('Duration in seconds').fill('6');
    await app.page
      .getByRole('switch', { name: 'Automatically approve scripts and generate voice' })
      .click();
    await app.page.getByLabel('Voice provider').selectOption(choice.provider);
    await app.page.getByLabel('Voice model ID').fill(choice.model);
    await app.page.getByLabel('Voice ID').fill(choice.voice);
    await app.page.getByLabel('Voice limit per video (USD)').fill('0');
    await app.page.getByRole('button', { name: 'Estimate total cost' }).click();
    const confirmation = app.page.getByRole('dialog');
    await expect(confirmation.getByText(/Voice generation may incur charges/)).toBeVisible();
    await confirmation.getByRole('button', { name: 'Start batch' }).click();
    await expect(app.page.getByText('Voice ready', { exact: true })).toBeVisible();
    const project = JSON.parse(readFileSync(state().items[0]!.file!, 'utf8'));
    expect(project.script.status).toBe('approved');
    expect(project.script.voices).toHaveLength(2);
  } finally {
    await app?.app.close().catch(() => {});
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    home.cleanup();
  }
});
