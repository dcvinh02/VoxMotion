import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { VIDEO_FORMAT_IDS } from '../../src/core/project/formats';
import {
  SAMPLE_SUBTITLE_WORDS,
  SUBTITLE_STYLES,
  subtitleFrame,
} from '../../src/core/project/subtitles';
import { launchApp, makeDataDir } from './helpers';

test('subtitle style and font preview keeps original Vietnamese copy in bounds and follows word frames', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await page.getByTestId('nav-settings').click();
    await page.getByText('Subtitles', { exact: true }).click();
    const details = page.getByTestId('subtitle-preview').locator('../..');
    const preview = page.getByTestId('subtitle-preview');
    const range = page.getByRole('slider', { name: 'Subtitle preview frame' });
    const active = preview.locator('[data-subtitle-word][data-active]');
    await expect(active).toHaveText('5 tỷ');
    await expect(preview).not.toContainText('năm tỷ');
    for (const word of SAMPLE_SUBTITLE_WORDS) {
      await range.fill(String(subtitleFrame(word.startMs, 30)));
      await expect(active).toHaveText(word.text);
    }
    await range.fill('112');
    await expect(preview.locator('[data-subtitle-cue]')).toHaveCount(0);
    await range.fill('74');
    for (const format of VIDEO_FORMAT_IDS) {
      await details.getByRole('combobox', { name: 'Frame format' }).selectOption(format);
      for (const style of SUBTITLE_STYLES) {
        await details.getByRole('combobox', { name: 'Subtitle style' }).selectOption(style);
        const geometry = await preview.evaluate((element) => {
          const safe = element.querySelector('[data-subtitle-cue]')!.getBoundingClientRect();
          const box = element.querySelector('[data-subtitle-box]')!.getBoundingClientRect();
          const screen = element.getBoundingClientRect();
          const lines = [...element.querySelectorAll('[data-subtitle-line]')];
          return {
            fits:
              box.left >= safe.left - 0.1 &&
              box.right <= safe.right + 0.1 &&
              box.bottom <= screen.bottom + 0.1 &&
              box.top >= screen.top - 0.1 &&
              lines.every((line) => {
                const range = document.createRange();
                range.selectNodeContents(line);
                const r = range.getBoundingClientRect();
                return (
                  r.left >= box.left - 0.1 &&
                  r.right <= box.right + 0.1 &&
                  r.top >= box.top - 0.1 &&
                  r.bottom <= box.bottom + 0.1
                );
              }),
            lines: lines.length,
          };
        });
        expect(geometry.fits, `${format}/${style}`).toBe(true);
        expect(geometry.lines).toBeLessThanOrEqual(2);
      }
    }
    const fontFile = resolve(
      'node_modules/@fontsource/be-vietnam-pro/files/be-vietnam-pro-vietnamese-600-normal.woff2',
    );
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [file],
      })) as typeof dialog.showOpenDialog;
    }, fontFile);
    const imported = await page.evaluate(() =>
      window.voxmotion.typographyImport(false, 'Import test font'),
    );
    await page.getByText('Subtitles', { exact: true }).click();
    await page.getByText('Subtitles', { exact: true }).click();
    const id = imported.imported[0]!.id;
    await details.getByRole('combobox', { name: 'Font', exact: true }).selectOption(id);
    await page.getByRole('button', { name: 'Save for demo export' }).click();
    await expect
      .poll(() => page.evaluate(() => window.voxmotion.getBootstrap()))
      .toMatchObject({
        settings: { subtitlePreference: { style: 'marker', font: id } },
      });
    await expect(preview.locator('[data-subtitle-box]')).toHaveCSS(
      'font-family',
      new RegExp(`VoxFont-${id}`, 'u'),
    );
  } finally {
    await app.close();
    home.cleanup();
  }
});
