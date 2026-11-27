import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { encodeWav } from '../../src/audio/wav';
import { LIBRARY_ASSET_MIME } from '../../src/core/library';
import { TEXT_STYLES } from '../../src/core/textStyles';
import { dataFolderOf, launchApp, makeDataDir, stubOpenDialog, stubSaveDialog } from './helpers';

test('indexes and thumbnails image, SVG, audio, font and text style, then moves a category', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await page.getByTestId('nav-library').click();
    const category = page.getByRole('button', { name: /^Animals/ });
    await expect(category).toBeVisible();
    const library = join(dataFolderOf(home.dir), 'library');
    const icons = [
      [
        'images/animals/Mèo.svg',
        Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="30" fill="#ae5826"/></svg>',
        ),
      ],
      [
        'audio/music/calm/Nhạc.wav',
        encodeWav(
          Float32Array.from({ length: 48000 }, (_, i) => Math.sin(i * 0.09) * 0.4),
          { channels: 1 },
        ),
      ],
      ['text-styles/Style.json', Buffer.from(JSON.stringify(TEXT_STYLES[0]))],
    ] as const;
    for (const [path, bytes] of icons) writeFileSync(join(library, path), bytes);
    copyFileSync(
      resolve('src/ui/art/assets/apollo17.jpg'),
      join(library, 'images/animals/Pixel.jpg'),
    );
    copyFileSync(
      resolve(
        'node_modules/@fontsource/be-vietnam-pro/files/be-vietnam-pro-vietnamese-600-normal.woff2',
      ),
      join(library, 'fonts', 'Font.woff2'),
    );
    await page.getByRole('button', { name: 'Index library folders' }).click();
    await expect(page.getByText('Indexed 5 new assets')).toBeVisible();
    await expect(
      page.getByTestId('page-library').getByTestId('library-tile').locator('img'),
    ).toHaveCount(5, {
      timeout: 25000,
    });
    const sizes = await page
      .getByTestId('page-library')
      .getByTestId('library-tile')
      .locator('img')
      .evaluateAll(async (nodes) => {
        return Promise.all(
          nodes.map(async (node) => {
            const img = node as HTMLImageElement;
            await img.decode();
            return [img.naturalWidth, img.naturalHeight];
          }),
        );
      });
    expect(sizes.every(([w, h]) => w! >= 240 && h! >= 156)).toBe(true);
    const search = page.getByRole('textbox', { name: 'Search assets' });
    await search.fill('cat');
    await expect(page.getByRole('button', { name: 'Mèo', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Mèo', exact: true }).click();
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => window.voxmotion.libraryCandidates({ text: 'meo' })))
      .toMatchObject({ items: [{ name: 'Mèo' }] });
    const asset = (await page.evaluate(() => window.voxmotion.librarySearch({ text: 'meo' })))
      .items[0]!;
    await expect
      .poll(() =>
        page
          .getByTestId('library-tile')
          .filter({ hasText: 'Mèo' })
          .evaluate((node, mime) => {
            const dataTransfer = new DataTransfer();
            node.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
            return dataTransfer.getData(mime);
          }, LIBRARY_ASSET_MIME),
      )
      .toBe(JSON.stringify({ id: asset.id, kind: 'svg' }));
    const projectDir = join(dataFolderOf(home.dir), 'projects', 'example-project');
    mkdirSync(projectDir);
    writeFileSync(
      join(projectDir, 'project.json'),
      JSON.stringify({
        meta: { title: 'Reference project' },
        assets: [{ libraryAssetId: asset.id }],
      }),
    );
    const details = page.getByRole('complementary', { name: 'Asset details' });
    await details
      .getByRole('textbox', { name: 'Vietnamese tags (comma-separated)' })
      .fill('Giấy vàng');
    await details.getByRole('textbox', { name: 'License' }).fill('CC0');
    await details.getByRole('button', { name: 'Save metadata' }).click();
    await expect(details.getByText('Reference project', { exact: true })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => window.voxmotion.librarySearch({ labels: ['giay vang'] })))
      .toMatchObject({ items: [{ name: 'Mèo', license: 'CC0' }] });
    await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('approved');
    await expect(page.getByRole('button', { name: 'Mèo', exact: true })).toBeVisible();
    await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('');
    await search.fill('');
    await page.getByRole('button', { name: 'Audio', exact: true }).click();
    await page.evaluate(() => {
      const play = HTMLAudioElement.prototype.play;
      const pause = HTMLAudioElement.prototype.pause;
      HTMLAudioElement.prototype.play = async function () {
        await play.call(this);
        document.documentElement.dataset.auditionPlaying = String(!this.paused);
      };
      HTMLAudioElement.prototype.pause = function () {
        pause.call(this);
        document.documentElement.dataset.auditionPlaying = 'false';
      };
    });
    const audio = page.getByRole('button', { name: 'Nhạc', exact: true });
    await audio.hover();
    await expect(page.locator('html')).toHaveAttribute('data-audition-playing', 'true');
    await page.getByRole('button', { name: 'Audio', exact: true }).hover();
    await expect(page.locator('html')).toHaveAttribute('data-audition-playing', 'false');
    await audio.focus();
    await page.keyboard.press('Space');
    await expect(page.locator('html')).toHaveAttribute('data-audition-playing', 'true');
    await page.keyboard.press('Space');
    await expect(page.locator('html')).toHaveAttribute('data-audition-playing', 'false');
    await page.keyboard.press('Enter');
    await details.getByRole('button', { name: 'Listen', exact: true }).click();
    await expect(details.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    await details.getByRole('button', { name: 'Stop', exact: true }).click();
    await page.getByRole('button', { name: 'All assets' }).click();
    await search.fill('cat');
    await category.click();
    await page.getByRole('button', { name: 'Edit category', exact: true }).click();
    await page.getByRole('textbox', { name: 'Folder slug' }).fill('wildlife');
    await page.getByRole('button', { name: 'Save category' }).click();
    await expect.poll(() => existsSync(join(library, 'images/wildlife/Mèo.svg'))).toBe(true);
    await page.getByRole('checkbox', { name: 'Select Mèo' }).check();
    await page.getByRole('button', { name: 'Move to trash', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Mèo', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Trash', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Select Mèo' }).check();
    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    await page.getByRole('button', { name: 'All assets' }).click();

    await expect(page.getByRole('button', { name: 'Mèo', exact: true })).toBeVisible();
  } finally {
    await app.close();
    home.cleanup();
  }
});

test('reviews a folder with actual previews and moves a VoxMotion package to another profile', async () => {
  const home = makeDataDir();
  const other = makeDataDir();
  const imported = join(home.dir, 'Incoming');
  const output = join(home.dir, 'library.zip');
  mkdirSync(imported);
  const image =
    '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><circle cx="30" cy="30" r="22" fill="#a63117"/></svg>';
  writeFileSync(join(imported, 'A Red.svg'), image);
  writeFileSync(join(imported, 'B Copy.svg'), image);
  writeFileSync(join(imported, 'C Blue.svg'), image.replace('#a63117', '#1237da'));
  writeFileSync(
    join(imported, 'audio (3).wav'),
    encodeWav(
      Float32Array.from({ length: 8000 }, (_, i) => Math.sin(i / 10) * 0.3),
      {
        channels: 1,
        sampleRate: 8000,
      },
    ),
  );
  writeFileSync(join(imported, 'Unsupported.txt'), 'ignore');
  writeFileSync(join(imported, 'Broken.png'), 'broken');
  copyFileSync(resolve('tests/fixtures/library-sample.heic'), join(imported, 'IMG_0231.HEIC'));
  writeFileSync(
    join(imported, 'F Still.gif'),
    Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
  );

  const first = await launchApp(home.dir, 'en');
  try {
    const { page, app } = first;
    await page.getByTestId('nav-library').click();
    await page.getByRole('button', { name: 'Awaiting review' }).click();
    await stubOpenDialog(app, imported);
    await page.getByRole('button', { name: 'Choose folder' }).click();
    const review = page.getByRole('region', { name: 'Review new assets' });
    await expect(review.getByText('Processed 6 assets')).toBeVisible();
    await expect(review.getByText(/Broken.png.*Invalid or unreadable/)).toBeVisible();
    await expect(review.getByText(/Unsupported.txt.*Unsupported format/)).toBeVisible();
    await expect(review.locator('li img')).toHaveCount(6);
    const detected = await page.evaluate(() => window.voxmotion.importList());
    expect(detected.find(({ original }) => original.endsWith('audio (3).wav'))).toMatchObject({
      edit: { kind: 'sfx', labels: { en: expect.arrayContaining(['sfx']) } },
      audio: { duration: 1, loudness: expect.any(Number) },
    });
    expect(detected.find(({ original }) => original.endsWith('IMG_0231.HEIC'))).toMatchObject({
      analysis: { width: 40, height: 40, dominant: expect.stringMatching(/^#[0-9a-f]{6}$/) },
    });
    const duplicate = review.locator('li').filter({ hasText: 'B Copy.svg' });
    await expect(duplicate.getByText('Same content as Incoming/A Red.svg')).toBeVisible();
    await duplicate
      .getByRole('combobox', { name: 'Same content as Incoming/A Red.svg' })
      .selectOption('skip');
    const firstImage = review
      .locator('li')
      .filter({ has: page.getByRole('checkbox', { name: 'Incoming/A Red.svg', exact: true }) });
    await firstImage
      .getByRole('combobox', { name: 'Category', exact: true })
      .selectOption({ label: 'Animals' });
    await firstImage.getByRole('textbox', { name: 'License' }).fill('CC0');
    await firstImage.getByRole('button', { name: 'Apply to entire group' }).click();
    await expect(
      review
        .locator('li')
        .filter({ hasText: 'C Blue.svg' })
        .getByRole('textbox', { name: 'License' }),
    ).toHaveValue('CC0');
    await review.getByRole('button', { name: 'Listen', exact: true }).click();
    await expect(review.locator('audio')).toHaveCount(1);
    await expect
      .poll(() => review.locator('audio').evaluate((audio: HTMLAudioElement) => audio.duration))
      .toBe(1);
    await review.getByRole('button', { name: /Select group/ }).click();
    await review.getByRole('button', { name: /Review 6 items/ }).click();
    await expect(review.getByText('Processed 5 assets')).toBeVisible();
    await expect(review.getByRole('heading', { name: 'Review new assets' })).toHaveCount(0);
    await page.getByRole('button', { name: 'All assets' }).click();
    await expect(page.getByRole('button', { name: 'C Blue', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Awaiting review' }).click();
    await stubSaveDialog(app, output);
    await review.getByRole('button', { name: 'Export VoxMotion package' }).click();
    await expect.poll(() => existsSync(output)).toBe(true);

    const second = await launchApp(other.dir, 'en');
    try {
      await second.page.getByTestId('nav-library').click();
      await second.page.getByRole('button', { name: 'Awaiting review' }).click();
      await stubOpenDialog(second.app, output);
      await second.page.getByRole('button', { name: 'Import VoxMotion package' }).click();
      await expect(second.page.getByText('Processed 5 assets')).toBeVisible();
      await expect(second.page.getByRole('heading', { name: 'Review new assets' })).toHaveCount(0);
      await expect
        .poll(() => second.page.evaluate(() => window.voxmotion.librarySearch({ text: 'blue' })))
        .toMatchObject({
          items: [
            {
              name: 'C Blue',
              license: 'CC0',
              review: 'approved',
              path: 'images/animals/svg_animals_general_c-blue_1.svg',
            },
          ],
        });
      const drop = second.page.locator('.vm-library-import__drop');
      await drop.evaluate((zone) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.id = 'test-drop-file';
        zone.append(input);
        input.addEventListener('change', () => {
          const dataTransfer = new DataTransfer();
          dataTransfer.items.add(input.files![0]!);
          zone.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }));
          input.remove();
        });
      });
      await second.page
        .locator('#test-drop-file')
        .setInputFiles(
          resolve(
            'node_modules/@fontsource/be-vietnam-pro/files/be-vietnam-pro-vietnamese-600-normal.woff2',
          ),
        );
      const secondReview = second.page.getByRole('region', { name: 'Review new assets' });
      await expect(secondReview.getByText('Processed 1 assets')).toBeVisible();
      await secondReview.getByRole('button', { name: /Select group/ }).click();
      await secondReview.getByRole('button', { name: /Review 1 items/ }).click();
      await expect
        .poll(() =>
          second.page.evaluate(async () =>
            (await window.voxmotion.typographyList()).fonts.map(({ file }) => file),
          ),
        )
        .toEqual([expect.stringMatching(/^font_fonts_general_.*\.woff2$/)]);
    } finally {
      await second.app.close();
    }
  } finally {
    await first.app.close();
    home.cleanup();
    other.cleanup();
  }
});

test('scrolls 50,000 assets with a bounded number of cards and matches both themes', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await page.setViewportSize({ width: 1320, height: 900 });
    await app.evaluate(({ ipcMain }) => {
      let ready = false;
      ipcMain.removeHandler('library:model');
      ipcMain.removeHandler('library:downloadmodel');
      ipcMain.handle('library:model', () => ready);
      ipcMain.handle('library:downloadmodel', () => {
        ready = true;
      });
    });

    const root = join(dataFolderOf(home.dir), 'library');
    const db = new DatabaseSync(join(root, 'library.db'));
    const thumbnail = 'thumbnails/test.png';
    const image = await app.evaluate(
      ({ nativeImage }, file) =>
        nativeImage.createFromPath(file).resize({ width: 240 }).toPNG().toString('base64'),
      resolve('src/ui/art/assets/apollo17.jpg'),
    );
    writeFileSync(join(root, thumbnail), Buffer.from(image, 'base64'));
    try {
      const row = db.prepare("SELECT id FROM categories WHERE slug='animals'").get()!;
      const insert = db.prepare(
        "INSERT INTO assets(path,category_id,kind,meta,review,thumbnail,search_text) VALUES(?,?,'image',?,'approved',?,?)",
      );
      db.exec('BEGIN');
      for (let i = 1; i <= 50_000; i++) {
        const path = `images/animals/asset-${i}.png`;
        insert.run(
          path,
          row.id!,
          JSON.stringify({
            path,
            categoryId: row.id,
            kind: 'image',
            name: `Paper animal ${i}`,
            labels: { vi: [], en: [] },
            parts: [],
            license: '',
            source: '',
            review: 'approved',
          }),
          thumbnail,
          'paper animal',
        );
      }
      db.exec('COMMIT');
    } finally {
      db.close();
    }
    await page.getByTestId('nav-library').click();
    await page.getByRole('button', { name: 'Download local search model' }).click();
    await expect(page.getByRole('button', { name: 'Download local search model' })).toHaveCount(0);
    await expect(page.getByTitle('Local search model ready')).toBeVisible();
    await expect(page.getByText('50000 assets', { exact: true })).toBeVisible();
    const tiles = page.getByTestId('library-tile');
    const scroll = page.getByTestId('library-scroll');
    await expect(
      page.getByRole('button', { name: 'Paper animal 50000', exact: true }),
    ).toBeVisible();
    expect(await tiles.count()).toBeLessThan(60);
    const started = Date.now();
    await scroll.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expect(page.getByRole('button', { name: 'Paper animal 1', exact: true })).toBeVisible({
      timeout: 2500,
    });
    const elapsed = Date.now() - started;
    process.stdout.write(
      `Library virtual scroll 50,000: ${elapsed} ms, ${await tiles.count()} cards at the bottom\n`,
    );
    expect(elapsed).toBeLessThan(2500);
    expect(await tiles.count()).toBeLessThan(60);
    await scroll.evaluate((element) => {
      element.scrollTop = 0;
    });
    await page.getByRole('button', { name: 'Paper animal 50000', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Paper animal 50000', exact: true }),
    ).toBeVisible();
    const expandedWidth = await scroll.evaluate((element) => element.clientWidth);
    await page.getByRole('button', { name: 'Close asset details' }).click();
    await expect(page.getByRole('complementary', { name: 'Asset details' })).toHaveCount(0);
    await expect
      .poll(() => scroll.evaluate((element) => element.clientWidth))
      .toBeGreaterThan(expandedWidth);
    await page.getByRole('button', { name: 'Paper animal 50000', exact: true }).click();
    await expect(page.getByRole('complementary', { name: 'Asset details' })).toBeVisible();
    await page.locator('body').evaluate(() => document.fonts.ready.then(() => true));
    for (const theme of ['light', 'dark'] as const) {
      await page.locator('html').evaluate((node, value) => {
        node.dataset.theme = value;
      }, theme);
      await expect(page.getByTestId('page-library')).toHaveScreenshot(`library-${theme}.png`, {
        animations: 'disabled',
        maxDiffPixelRatio: 0.015,
      });
    }
  } finally {
    await app.close();
    home.cleanup();
  }
});
