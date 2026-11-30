import { expect, test } from '@playwright/test';
import { launchApp, makeDataDir } from './helpers';

test('creates a blank brand, previews it and offers the project opt-out', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await page.getByTestId('nav-brand').click();
    await expect(page.getByLabel('Display name')).toHaveValue('');
    await page.getByLabel('Display name').fill('Fixture Studio');
    await page.getByLabel('Closing card', { exact: true }).fill('End of the exhibit');
    await page.getByLabel('Position').selectOption('bottom-left');
    await page.getByLabel('Set as default').check();
    await expect(page.locator('.vm-brand__preview').first()).toContainText('End of the exhibit');
    await page.getByRole('button', { name: 'Save brand' }).click();
    await expect(page.getByRole('status')).toHaveText('Saved');
    await page.getByTestId('nav-projects').click();
    const choice = page.getByLabel('Brand', { exact: true });
    await expect(choice.locator('option')).toHaveText([
      'Use default brand',
      'No brand',
      'Fixture Studio',
    ]);
    await choice.selectOption('none');
    await expect(choice).toHaveValue('none');
  } finally {
    await app.close();
    home.cleanup();
  }
});
