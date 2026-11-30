import { createServer } from 'node:http';
import { once } from 'node:events';
import { expect, test, type ElectronApplication } from '@playwright/test';
import { launchApp, makeDataDir } from './helpers';

async function stubVault(app: ElectronApplication) {
  await app.evaluate(({ safeStorage }) => {
    safeStorage.isEncryptionAvailable = () => true;
    safeStorage.encryptString = (value: string) => Buffer.from([...value].reverse().join(''));
    safeStorage.decryptString = (value: Buffer) => [...value.toString()].reverse().join('');
  });
}

test('configures providers and budgets, reads cached catalogs, and prompts for missing credentials', async () => {
  let calls = 0;
  const headers: (string | undefined)[] = [];
  const server = createServer((req, res) => {
    expect(req.method).toBe('GET');
    expect(req.url).toBe('/v1/models');
    if (req.headers.authorization === 'Bearer wrong-test-key') res.statusCode = 401;
    calls++;
    headers.push(req.headers.authorization);
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify({
        data: [{ id: 'fixture-editorial', capabilities: { vision: true } }, { id: 'fixture-text' }],
      }),
    );
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Fixture needs a port.');
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  let reopened: ElectronApplication | undefined;
  try {
    await stubVault(app);
    // Settings links to the AI tab, which now has its own place in the sidebar.
    await page.getByTestId('nav-settings').click();
    await page
      .getByTestId('page-settings')
      .getByRole('button', { name: 'AI', exact: true })
      .click();
    await expect(page.getByTestId('nav-ai')).toHaveAttribute('aria-current', 'page');
    const ai = page.getByRole('region', { name: 'AI', exact: true });
    const service = ai.getByLabel('Service', { exact: true });
    await ai.getByLabel('Display name', { exact: true }).fill('Cloud fixture');
    await ai.getByRole('button', { name: 'Check and save' }).click();
    await expect(ai.getByRole('alert')).toContainText('No credential is saved');
    await ai.getByRole('button', { name: 'Open credential settings' }).click();
    await expect(ai.getByLabel('API key', { exact: true })).toBeFocused();
    await expect(page.getByText('MOCK MODE', { exact: false })).toHaveCount(0);

    await ai.getByRole('radio', { name: 'Voice AI', exact: true }).click();
    await expect(service.locator('option')).toHaveText([
      'ElevenLabs',
      'OpenAI',
      'Google Cloud',
      'Local TTS',
    ]);
    await expect(ai.getByText('Models by task')).toHaveCount(0);
    await ai.getByRole('radio', { name: 'Task AI', exact: true }).click();
    await service.selectOption('compatible');
    await ai.getByLabel('Display name', { exact: true }).fill('Local fixture');
    await ai
      .getByLabel('Server address', { exact: true })
      .fill(`http://127.0.0.1:${address.port}/v1`);
    const credential = ai.getByLabel('API key', { exact: true });
    await credential.fill('wrong-test-key');
    await ai.getByRole('button', { name: 'Check and save' }).click();
    await expect(ai.getByRole('alert')).toContainText('rejected the credential');
    await credential.fill('valid-test-key');
    await ai.getByRole('button', { name: 'Check and save' }).click();
    await expect(
      ai.getByText(/Connection successful · \d+ ms · Configuration saved/),
    ).toBeVisible();
    await expect(credential).toHaveValue('');
    await page.getByTestId('nav-home').click();
    await page.getByTestId('nav-ai').click();
    await expect(ai.getByLabel('Display name', { exact: true })).toHaveValue('Local fixture');
    for (let i = 0; i < 2; i++) {
      await ai.getByRole('button', { name: 'Check connection', exact: true }).click();
      await expect.poll(() => calls).toBe(3 + i);
      await expect(ai.getByText(/Connection successful · \d+ ms/)).toBeVisible();
    }
    expect(headers).toEqual([
      'Bearer wrong-test-key',
      'Bearer valid-test-key',
      'Bearer valid-test-key',
      'Bearer valid-test-key',
    ]);
    await ai.getByRole('button', { name: 'Model list', exact: true }).click();
    await expect(ai.getByRole('table').getByText('fixture-editorial').first()).toBeVisible();
    await ai.getByLabel('Filter by capability').selectOption('image');
    await expect(ai.getByRole('table').getByText('fixture-text')).toHaveCount(0);
    await ai.getByRole('button', { name: 'Model list', exact: true }).click();
    await expect(ai.getByRole('button', { name: 'Refresh' })).toBeEnabled();
    expect(calls).toBe(5);
    await ai.getByRole('button', { name: 'Refresh' }).click();
    await expect.poll(() => calls).toBe(6);

    await ai.getByLabel('Script', { exact: true }).selectOption({ label: 'Local fixture' });
    await ai.getByLabel('Model', { exact: true }).fill('fixture-editorial');
    await ai.getByRole('button', { name: 'Save model assignments' }).click();
    await expect(ai.getByText('Saved', { exact: true })).toBeVisible();
    await page.getByTestId('nav-costs').click();
    await page.getByLabel('Monthly cap (USD)').fill('12');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    const result = await page.evaluate(() => window.voxmotion.aiState());
    expect(result).toMatchObject({
      ok: true,
      data: { budget: { limitUsd: 12 }, routes: { script: { model: 'fixture-editorial' } } },
    });
    await app.close();
    const reopenedSession = await launchApp(home.dir, 'en');
    reopened = reopenedSession.app;
    await stubVault(reopened);
    await reopenedSession.page.getByTestId('nav-ai').click();
    const restored = reopenedSession.page.getByRole('region', { name: 'AI', exact: true });
    await expect(restored.getByLabel('Display name', { exact: true })).toHaveValue('Local fixture');
    await expect(restored.getByLabel('Model', { exact: true })).toHaveValue('fixture-editorial');
    await restored.getByRole('button', { name: 'Check connection', exact: true }).click();
    await expect(restored.getByText(/Connection successful · \d+ ms/)).toBeVisible();
    expect(headers.at(-1)).toBe('Bearer valid-test-key');
  } finally {
    if (reopened) await reopened.close();
    else await app.close();
    server.close();
    home.cleanup();
  }
});
