import { VI_FONT_SAMPLE } from '../../src/core/textStyles';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { launchApp, makeDataDir } from './helpers';

test('Vietnamese font import, style editing, thumbnails and text bounds', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await page.setViewportSize({ width: 1200, height: 1000 });
    await page.evaluate(async (sample) => {
      await Promise.all([
        document.fonts.load('800 16px "Be Vietnam Pro"', sample + '…'),
        document.fonts.load('500 16px "JetBrains Mono"', sample + '…'),
      ]);
    }, VI_FONT_SAMPLE);
    await page.getByTestId('nav-settings').click();
    await page.getByText('On-screen text', { exact: true }).click();
    const gallery = page.getByTestId('text-style-gallery');
    await expect(gallery.getByRole('button')).toHaveCount(15);
    expect(await gallery.screenshot({ scale: 'css' })).toMatchSnapshot(
      'vietnamese-text-styles.png',
      { maxDiffPixelRatio: 0.008 },
    );
    const sample = page.getByRole('textbox', { name: 'Vietnamese preview text' });
    await sample.fill(
      'Tiếng Việt rực rỡ: 999.999.999.999 đồng. Bé kể chuyện về những ước mơ, đốm lửa và ánh trăng.',
    );
    expect(
      await gallery.evaluate((el) => {
        return [...el.querySelectorAll('[data-styled-text]')].flatMap((container, index) => {
          const outer = container.getBoundingClientRect();
          return [
            ...container.querySelectorAll('[data-style-line], [data-style-line] > span'),
          ].flatMap((line) => {
            const rect = line.getBoundingClientRect();
            return rect.left < outer.left - 0.5 ||
              rect.right > outer.right + 0.5 ||
              rect.top < outer.top - 0.5 ||
              rect.bottom > outer.bottom + 0.5
              ? [index]
              : [];
          });
        });
      }),
    ).toEqual([]);
    expect(await gallery.screenshot({ scale: 'css' })).toMatchSnapshot(
      'vietnamese-text-styles-long.png',
      { maxDiffPixelRatio: 0.008 },
    );

    for (const button of await gallery.getByRole('button').all()) {
      await button.click();
      const preview = page.locator('.vm-typography__sample [data-styled-text]');
      await expect(preview).not.toHaveAttribute('data-truncated');
      expect(
        await preview.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          return [...el.querySelectorAll('[data-style-line]')].every((line) => {
            const bounds = line.getBoundingClientRect();
            return (
              bounds.left >= rect.left - 0.5 &&
              bounds.right <= rect.right + 0.5 &&
              bounds.top >= rect.top - 0.5 &&
              bounds.bottom <= rect.bottom + 0.5
            );
          });
        }),
      ).toBe(true);
    }
    const latin = resolve(
      'node_modules/@fontsource/be-vietnam-pro/files/be-vietnam-pro-latin-600-normal.woff2',
    );
    const corrupt = join(home.dir, 'broken.woff2');
    writeFileSync(corrupt, 'invalid');
    await app.evaluate(
      ({ dialog }, files) => {
        dialog.showOpenDialog = (async () => ({
          canceled: false,
          filePaths: files,
        })) as typeof dialog.showOpenDialog;
      },
      [latin, corrupt],
    );
    await page.getByRole('button', { name: 'Import font files' }).click();
    await expect(page.getByText('Imported 1, duplicates 0, rejected 1')).toBeVisible();
    const folder = join(home.dir, 'selected-folder');
    const nested = join(folder, 'nested');
    mkdirSync(nested, { recursive: true });
    copyFileSync(latin, join(folder, 'duplicate.woff2'));
    copyFileSync(
      resolve(
        'node_modules/@fontsource/be-vietnam-pro/files/be-vietnam-pro-vietnamese-600-normal.woff',
      ),
      join(nested, 'accents.woff'),
    );
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [path],
      })) as typeof dialog.showOpenDialog;
    }, folder);
    await page.getByRole('button', { name: 'Import font folder' }).click();
    await expect(page.getByText('Imported 1, duplicates 1, rejected 0')).toBeVisible();
    const font = page.getByRole('combobox', { name: 'Font', exact: true });
    const id = await font.locator('option').last().getAttribute('value');
    await font.selectOption(id!);
    await expect(page.getByText('Missing Vietnamese characters:', { exact: false })).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(async () => {
          await document.fonts.ready;
          return [...document.fonts].some(
            (face) => face.family.startsWith('VoxFont-') && face.status === 'loaded',
          );
        }),
      )
      .toBe(true);
    const name = page.getByRole('textbox', { name: 'Style name' });
    await name.fill('My Vietnamese style');
    await page.getByRole('button', { name: 'Save text style' }).click();
    await expect(gallery.getByRole('button', { name: 'My Vietnamese style' })).toBeVisible();
    await name.fill('Revised Vietnamese style');
    await page.getByRole('button', { name: 'Save text style' }).click();
    await expect(gallery.getByRole('button', { name: 'Revised Vietnamese style' })).toBeVisible();
    await expect(gallery.getByRole('button')).toHaveCount(16);
  } finally {
    await app.close();
    home.cleanup();
  }
});
