import { expect, test } from '@playwright/test';
import { launchApp, makeDataDir } from './helpers';

test('motion menu previews all presets at start, midpoint and end', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await page.setViewportSize({ width: 1200, height: 1000 });
    await page.getByTestId('nav-settings').click();
    const slider = page.getByRole('slider', { name: 'Motion preview progress' });
    const grid = page.getByTestId('motion-demo-grid');
    await expect(grid.getByRole('listitem')).toHaveCount(18);
    const snapshot = async (name: string) =>
      expect(await grid.screenshot({ scale: 'css' })).toMatchSnapshot(name, {
        maxDiffPixelRatio: 0.014,
      });
    await snapshot('motion-start.png');
    // Use the range's native keyboard increments so the renderer follows the regular input path.
    for (let step = 0; step < 5; step++) await slider.press('PageUp');
    await expect(slider).toHaveValue('50');
    await snapshot('motion-middle.png');
    await slider.press('End');
    await expect(slider).toHaveValue('100');
    await snapshot('motion-end.png');
    await page.getByRole('button', { name: 'Play motion samples' }).click();
    await expect(page.getByRole('button', { name: 'Pause motion samples' })).toBeVisible();
    await expect(slider).toHaveValue('100', { timeout: 5000 });
    await page.getByRole('combobox', { name: 'Motion group' }).selectOption('transition');
    await expect(grid.getByRole('listitem')).toHaveCount(4);
    await expect(grid.getByText('Turn page')).toBeVisible();
  } finally {
    await app.close();
    home.cleanup();
  }
});
