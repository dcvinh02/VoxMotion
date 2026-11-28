import { createServer } from 'node:http';
import { once } from 'node:events';
import { expect, test } from '@playwright/test';
import { launchApp, makeDataDir } from './helpers';

test('configures providers and budgets, reads cached catalogs, and prompts for missing credentials', async () => {
  let calls = 0;
  const server = createServer((req, res) => {
    expect(req.url).toBe('/v1/models');
    calls++;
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
  try {
    await page.getByTestId('nav-settings').click();
    const ai = page.getByRole('region', { name: 'AI', exact: true });
    const service = ai.getByLabel('Service', { exact: true });
    await ai.getByLabel('Display name', { exact: true }).fill('Cloud fixture');
    await ai.getByRole('button', { name: 'Save', exact: true }).click();
    await ai.getByRole('button', { name: 'Check connection' }).click();
    await expect(ai.getByRole('alert')).toContainText('No credential is saved');
    await ai.getByRole('button', { name: 'Open credential settings' }).click();
    await expect(ai.getByLabel('API key', { exact: true })).toBeFocused();
    await expect(page.getByText('MOCK MODE', { exact: false })).toHaveCount(0);

    await ai.getByLabel('Provider', { exact: true }).selectOption({ label: 'Add provider' });
    await service.selectOption('compatible');
    await ai.getByLabel('Display name', { exact: true }).fill('Local fixture');
    await ai
      .getByLabel('Server address', { exact: true })
      .fill(`http://127.0.0.1:${address.port}/v1`);
    await ai.getByRole('button', { name: 'Save', exact: true }).click();
    await ai.getByRole('button', { name: 'Model list', exact: true }).click();
    await expect(ai.getByRole('table').getByText('fixture-editorial').first()).toBeVisible();
    await ai.getByLabel('Filter by capability').selectOption('image');
    await expect(ai.getByRole('table').getByText('fixture-text')).toHaveCount(0);
    await ai.getByRole('button', { name: 'Model list', exact: true }).click();
    await expect(ai.getByRole('button', { name: 'Refresh' })).toBeEnabled();
    expect(calls).toBe(1);
    await ai.getByRole('button', { name: 'Refresh' }).click();
    await expect.poll(() => calls).toBe(2);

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
  } finally {
    await app.close();
    server.close();
    home.cleanup();
  }
});
