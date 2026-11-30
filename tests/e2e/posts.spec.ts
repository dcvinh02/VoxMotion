import { expect, test } from '@playwright/test';
import { launchApp, makeDataDir } from './helpers';

test('social settings start disabled and persist the configuration when enabled', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await page.getByTestId('nav-posts').click();
    const enabled = page.getByRole('switch', { name: 'Enable social posts' });
    await expect(enabled).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByText('Platforms', { exact: true })).toHaveCount(0);
    await enabled.click();
    await page.getByRole('checkbox', { name: 'TikTok' }).check();
    await page.getByLabel('Tone').fill('Informative');
    await page.getByRole('switch', { name: 'Create covers on export' }).click();
    await page.getByRole('button', { name: 'Save preferences' }).click();
    await page.getByTestId('nav-home').click();
    await page.getByTestId('nav-posts').click();
    await expect(enabled).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('checkbox', { name: 'TikTok' })).toBeChecked();
    await expect(page.getByLabel('Tone')).toHaveValue('Informative');
    await expect(page.getByRole('switch', { name: 'Create covers on export' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await enabled.click();
    await expect(page.getByText('Platforms', { exact: true })).toHaveCount(0);
  } finally {
    await app.close();
    home.cleanup();
  }
});
