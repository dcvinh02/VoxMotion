import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { dataFolderOf, launchApp, makeDataDir } from './helpers';

test('paper preview saves its default intensity', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await page.getByTestId('nav-settings').click();
    const intensity = page.getByRole('slider', { name: 'Paper effect intensity' });
    await expect(intensity).toHaveValue('65');
    await intensity.focus();
    await intensity.press('End');
    await page.locator('summary').filter({ hasText: 'Add material' }).click();
    await page.getByRole('textbox', { name: 'Material name' }).fill('Sea glass');
    await page.getByRole('button', { name: 'Add material', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Sea glass' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('button', { name: 'Save as default' }).click();
    await expect
      .poll(() => page.evaluate(() => window.voxmotion.getBootstrap()))
      .toMatchObject({
        settings: {
          paperIntensity: 100,
          paper: 'Sea glass',
          customPapers: [expect.objectContaining({ name: 'Sea glass' })],
        },
      });
    await expect(page.getByAltText('Earth from Apollo 17')).toHaveCount(2);
    const saved = JSON.parse(readFileSync(join(dataFolderOf(home.dir), 'settings.json'), 'utf8'));
    expect(saved).toMatchObject({ paper: 'Sea glass', paperIntensity: 100 });
  } finally {
    await app.close();
    home.cleanup();
  }
});

type FrameOptions = { frame?: number; seed?: number; performance?: boolean };

test('paper visuals, seed determinism and 20-layer frame budget', async () => {
  const { build } = await import('vite');
  const bundle = await build({
    configFile: false,
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      lib: {
        entry: resolve('tests/fixtures/paper-preview.jsx'),
        name: 'PaperPreview',
        formats: ['iife'],
      },
    },
  });
  if (!Array.isArray(bundle) || !('output' in bundle[0]!))
    throw new Error('Missing paper fixture bundle');
  const script = bundle[0].output.find((output) => output.type === 'chunk')?.code;
  if (!script) throw new Error('Missing paper fixture script');

  const home = makeDataDir();
  const { app } = await launchApp(home.dir);
  try {
    const opened = app.context().waitForEvent('page');
    const windowId = await app.evaluate(async ({ BrowserWindow }, code) => {
      const window = new BrowserWindow({
        width: 1120,
        height: 1140,
        useContentSize: true,
        show: false,
        webPreferences: { backgroundThrottling: false },
      });
      await window.loadURL('data:text/html,<meta charset=utf-8><div id=paper></div>');
      await window.webContents.executeJavaScript(code);
      return window.id;
    }, script);
    const page = await opened;
    const draw = (options: FrameOptions) =>
      page.evaluate((args) => {
        (window as unknown as { paperFrame(options: FrameOptions): void }).paperFrame(args);
        return Promise.all(Array.from(document.images, (image) => image.decode())).then(
          () => undefined,
        );
      }, options);
    const frame = page.getByTestId('frame');
    await draw({});
    const initial = await frame.screenshot({ scale: 'css' });
    expect(initial).toMatchSnapshot('paper-materials-and-effects.png', {
      maxDiffPixelRatio: 0.01,
    });
    await draw({ frame: 72 });
    const advanced = await frame.screenshot({ scale: 'css' });
    expect(advanced).toMatchSnapshot('paper-motion-frame-72.png', { maxDiffPixelRatio: 0.01 });
    expect(advanced.equals(initial)).toBe(false);
    await draw({ seed: 1234 });
    expect((await frame.screenshot({ scale: 'css' })).equals(initial)).toBe(false);
    await draw({});
    expect((await frame.screenshot({ scale: 'css' })).equals(initial)).toBe(true);

    await draw({ performance: true });
    const timings = await app.evaluate(async ({ BrowserWindow }, id) => {
      const window = BrowserWindow.fromId(id);
      if (!window) throw new Error('Missing paper preview window');
      const bounds = { x: 8, y: 8, width: 1080, height: 1080 };
      const capture = async () => {
        const image = await window.webContents.capturePage(bounds, { stayHidden: true });
        const { width, height } = image.getSize();
        if (width < bounds.width || height < bounds.height) {
          throw new Error(`Unexpected paper frame capture size: ${width}×${height}`);
        }
      };
      await capture();
      const durations: number[] = [];
      for (let i = 1; i <= 12; i++) {
        const started = performance.now();
        await window.webContents.executeJavaScript(
          `paperFrame({performance:true, frame:${i * 3}})`,
        );
        await capture();
        durations.push(performance.now() - started);
      }
      return durations;
    }, windowId);
    const p90 = timings.toSorted((a, b) => a - b)[Math.ceil(timings.length * 0.9) - 1]!;
    await test.info().attach('20-layer frame timings', {
      body: JSON.stringify({ timings, p90 }),
      contentType: 'application/json',
    });
    expect(p90, 'Warm-cache p90 for a 1080×1080 frame including native capture').toBeLessThan(180);
  } finally {
    await app.close();
    home.cleanup();
  }
});
