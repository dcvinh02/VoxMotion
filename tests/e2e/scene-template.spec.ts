import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { VIDEO_FORMAT_IDS, VIDEO_FORMATS, type VideoFormat } from '../../src/core/project/formats';
import {
  SCENE_TEMPLATE_IDS,
  SCENE_VARIANTS,
  type SceneVariant,
} from '../../src/core/project/sceneTemplates';
import { launchApp, makeDataDir } from './helpers';

test('scene preview selects layouts and saves editable suggestion collections', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await page.getByTestId('nav-settings').click();
    const preview = page.getByTestId('scene-template-preview');
    await page.getByRole('combobox', { name: 'Frame format' }).selectOption('9:16');
    await page.getByRole('combobox', { name: 'Layout variant' }).selectOption('feature');
    await page.getByRole('combobox', { name: 'Scene template' }).selectOption('photo');
    await expect(preview.getByAltText('Earth from Apollo 17')).toBeVisible();
    await page.getByRole('combobox', { name: 'Scene template' }).selectOption('map');
    await expect(
      page.getByText('The preview uses a coordinate grid.', { exact: false }),
    ).toBeVisible();

    await page.getByText('Edit suggestion collections', { exact: true }).click();
    const edit = page.getByRole('textbox', { name: 'Suggestions JSON' });
    await edit.fill('{');
    await expect(page.getByRole('button', { name: 'Save suggestions' })).toBeDisabled();
    const packs = [
      { id: 'custom', label: { vi: 'Bộ riêng', en: 'Custom pack' }, templates: ['steps', 'quote'] },
    ];
    await edit.fill(JSON.stringify(packs));
    await page.getByRole('button', { name: 'Save suggestions' }).click();
    await page.getByRole('combobox', { name: 'Suggested collection' }).selectOption('custom');
    await expect(
      page.getByRole('combobox', { name: 'Scene template' }).locator('option'),
    ).toHaveCount(2);
    await expect
      .poll(() => page.evaluate(() => window.voxmotion.getBootstrap()))
      .toMatchObject({
        settings: { sceneSuggestions: packs },
      });
    await edit.fill('[]');
    await page.getByRole('button', { name: 'Save suggestions' }).click();
    await expect(
      page.getByRole('combobox', { name: 'Suggested collection' }).locator('option'),
    ).toHaveCount(1);
  } finally {
    await app.close();
    home.cleanup();
  }
});

type MatrixOptions = { format: VideoFormat; variant: SceneVariant };

test('all template, format, variant and Vietnamese copy combinations fit without collisions', async () => {
  test.setTimeout(150_000);
  const { build } = await import('vite');
  const bundle = await build({
    configFile: false,
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      lib: {
        entry: resolve('tests/fixtures/scene-template-preview.jsx'),
        name: 'SceneMatrix',
        formats: ['iife'],
      },
    },
  });
  if (!Array.isArray(bundle) || !('output' in bundle[0]!))
    throw new Error('Missing scene matrix bundle');
  const script = bundle[0].output.find((output) => output.type === 'chunk')?.code;
  if (!script) throw new Error('Missing scene matrix script');

  const home = makeDataDir();
  const { app } = await launchApp(home.dir);
  try {
    const opened = app.context().waitForEvent('page');
    await app.evaluate(async ({ BrowserWindow }, code) => {
      const window = new BrowserWindow({
        width: 640,
        height: 800,
        show: false,
        useContentSize: true,
        webPreferences: { backgroundThrottling: false },
      });
      await window.loadURL(
        'data:text/html,<meta charset=utf-8><body style="margin:0"><div id="scene-matrix"></div>',
      );
      await window.webContents.executeJavaScript(code);
    }, script);
    const page = await opened;
    const allIssues: string[] = [];
    let total = 0;
    for (const format of VIDEO_FORMAT_IDS) {
      for (const variant of SCENE_VARIANTS) {
        await page.evaluate(
          (options: MatrixOptions) =>
            (
              window as unknown as { drawSceneMatrix(options: MatrixOptions): Promise<void> }
            ).drawSceneMatrix(options),
          { format, variant },
        );
        const { issues, cases } = await page.evaluate((width) => {
          const issues: string[] = [];
          const cases = document.querySelectorAll<HTMLElement>('[data-matrix-case]');
          type Rect = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
          const epsilon = 0.1;
          const inside = (a: Rect, b: Rect) =>
            a.left >= b.left - epsilon &&
            a.top >= b.top - epsilon &&
            a.right <= b.right + epsilon &&
            a.bottom <= b.bottom + epsilon;
          const intersects = (a: Rect, b: Rect) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > epsilon &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > epsilon;
          for (const cell of cases) {
            const canvas = cell.querySelector<HTMLElement>('[data-scene-safe]')!;
            const bounds = canvas.getBoundingClientRect();
            const { x, y, w, h } = JSON.parse(canvas.dataset.sceneSafe!);
            const scale = bounds.width / width;
            const safe = {
              left: bounds.left + x * scale,
              top: bounds.top + y * scale,
              right: bounds.left + (x + w) * scale,
              bottom: bounds.top + (y + h) * scale,
            };
            const slots = [...canvas.querySelectorAll('[data-scene-slot]')];
            const rects = slots.map((slot) => slot.getBoundingClientRect());
            const report = (message: string) =>
              issues.push(`${cell.dataset.matrixCase} ${message}`);
            if (!slots.length) report('no content slots');
            slots.forEach((slot, i) => {
              const rect = rects[i]!;
              if (!inside(rect, safe)) report(`slot ${i} outside safe area`);
              if (slot.hasAttribute('data-truncated')) report(`slot ${i} truncated`);
              for (let j = 0; j < i; j++)
                if (intersects(rect, rects[j]!)) report(`slots ${i} and ${j} overlap`);
              for (const line of slot.querySelectorAll('[data-scene-line]')) {
                const range = document.createRange();
                range.selectNodeContents(line);
                if (!inside(range.getBoundingClientRect(), rect)) report(`line outside slot ${i}`);
              }
            });
          }
          return { issues, cases: cases.length };
        }, VIDEO_FORMATS[format].width);
        total += cases;
        allIssues.push(...issues);
        const name = `scene-${format.replace(':', 'x')}-${variant}.png`;
        expect(await page.getByTestId('scene-matrix').screenshot({ scale: 'css' })).toMatchSnapshot(
          name,
          { maxDiffPixelRatio: 0.006 },
        );
      }
    }
    expect(total).toBe(
      SCENE_TEMPLATE_IDS.length * VIDEO_FORMAT_IDS.length * SCENE_VARIANTS.length * 4,
    );
    expect(allIssues).toEqual([]);
  } finally {
    await app.close();
    home.cleanup();
  }
});
