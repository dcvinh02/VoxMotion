import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { PROJECT_SCHEMA_VERSION } from '../../src/core/project/schema';
import { dataFolderOf, launchApp, makeDataDir, stubSaveDialog } from './helpers';

test('imports, edits, previews, exports and reloads the global pronunciation dictionary', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await page.getByTestId('nav-settings').click();
    const summary = page.getByText('App pronunciation dictionary', { exact: true });
    await summary.click();
    const editor = page.locator('details.vm-pronunciation');
    const entries = [{ written: 'Nguyen', spoken: 'New yen', language: 'en' }];
    await editor.getByLabel('Import JSON', { exact: true }).setInputFiles({
      name: 'speech.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ version: 1, entries })),
    });
    await expect(editor.getByLabel('Written text', { exact: true })).toHaveValue('Nguyen');
    await editor.getByLabel('Pronunciation', { exact: true }).fill('Win');
    await editor.getByLabel('Enter a sentence to preview').fill('Nguyen traveled 3 km.');
    await expect(editor.locator('output')).toHaveText('Win traveled three kilometers.');
    const exportFile = join(home.dir, 'dictionary.json');
    await stubSaveDialog(app, exportFile);
    await editor.getByRole('button', { name: 'Export JSON' }).click();
    await expect(editor.getByText('Dictionary exported.')).toBeVisible();
    expect(JSON.parse(readFileSync(exportFile, 'utf8'))).toEqual({
      version: 1,
      entries: [{ ...entries[0], spoken: 'Win' }],
    });
    await editor.getByRole('button', { name: 'Save dictionary' }).click();
    await expect(editor.getByText('Dictionary saved.')).toBeVisible();
    await page.getByTestId('nav-home').click();
    await page.getByTestId('nav-settings').click();
    await summary.click();
    await expect(editor.getByLabel('Pronunciation', { exact: true })).toHaveValue('Win');
  } finally {
    await app.close();
    home.cleanup();
  }
});

test('saves a project pronunciation override without changing the app dictionary', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    const before = [{ written: 'Nguyen', spoken: 'New yen', language: 'en' as const }];
    await page.evaluate(
      (entries) => window.voxmotion.updateSettings({ pronunciation: entries }),
      before,
    );
    const id = '16340ef7-6044-4f67-8d9a-eaee7d122ea3';
    const folder = join(dataFolderOf(home.dir), 'projects', '2026-11-28_script-' + id);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, 'project.json');
    const date = '2026-11-28T00:00:00.000Z';
    writeFileSync(
      file,
      JSON.stringify({
        schemaVersion: 3,
        meta: {
          id,
          title: 'Pronunciation fixture',
          createdAt: date,
          updatedAt: date,
          language: 'en',
        },
        script: {
          promptVersion: 'script-v1',
          status: 'draft',
          scenes: [{ id: 'one', title: 'Intro', narration: 'Nguyen arrived.' }],
        },
        timeline: { fps: 30, durationInFrames: 150, tracks: [] },
        settings: { format: '9:16' },
      }),
    );
    await page.getByTestId('nav-projects').click();
    await page.getByLabel('Open saved script', { exact: false }).selectOption(file);
    await page.getByText('Project pronunciation dictionary', { exact: true }).click();
    const editor = page.locator('details.vm-pronunciation');
    await editor.getByLabel('Enter a sentence to preview').fill('Nguyen arrived.');
    await expect(editor.locator('output')).toHaveText('New yen arrived.');
    await editor.getByRole('button', { name: 'Add entry' }).click();
    await editor.getByLabel('Written text', { exact: true }).fill('Nguyen');
    await editor.getByLabel('Pronunciation', { exact: true }).fill('Win');
    await expect(editor.locator('output')).toHaveText('Win arrived.');
    await editor.getByRole('button', { name: 'Save dictionary' }).click();
    await expect(editor.getByText('Dictionary saved.')).toBeVisible();
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({
      schemaVersion: PROJECT_SCHEMA_VERSION,
      script: { pronunciation: [{ ...before[0], spoken: 'Win' }] },
    });
    const recording = page.getByRole('button', { name: 'Import recorded narration' });
    await expect(recording).toBeDisabled();
    await page.getByRole('button', { name: 'Approve script', exact: true }).click();
    await expect(recording).toBeEnabled();
    expect(JSON.parse(readFileSync(file, 'utf8')).script.status).toBe('approved');
    const bootstrap = await page.evaluate(() => window.voxmotion.getBootstrap());
    expect(bootstrap.settings.pronunciation).toEqual(before);
  } finally {
    await app.close();
    home.cleanup();
  }
});
