import { expect, test } from '@playwright/test';
import { launchApp, makeDataDir } from './helpers';

test('output loudness can be set for demo renders', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await page.getByTestId('nav-settings').click();
    const loudness = page.getByRole('slider', { name: 'Demo video output loudness' });
    await expect(loudness).toHaveValue('-14');
    await loudness.fill('-18');
    await expect
      .poll(() => page.evaluate(() => window.voxmotion.getBootstrap()))
      .toMatchObject({
        settings: { loudness: -18 },
      });
  } finally {
    await app.close();
    home.cleanup();
  }
});
