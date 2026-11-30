import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { dataFolderOf, launchApp, makeDataDir, stubOpenDialog } from './helpers';

test('imports and names a local asset directly from a missing scene slot', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    const id = '16340ef7-6044-4f67-8d9a-eaee7d122ea3';
    const folder = join(dataFolderOf(home.dir), 'projects', '2026-11-28_script-' + id);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, 'project.json');
    const date = '2026-11-28T00:00:00.000Z';
    const scene = {
      id: 'intro',
      title: 'Intro',
      narration: 'Trees provide shade.',
      onScreen: 'Shade',
      seconds: 6,
      template: 'hook',
      textStyle: 'ink',
      effects: [],
      cues: [],
      claims: [],
      requests: [{ kind: 'visual', category: 'nature', description: 'Local tree', tags: [] }],
      matches: [null],
      issues: [],
    };
    writeFileSync(
      file,
      JSON.stringify({
        schemaVersion: 5,
        meta: { id, title: 'Scene import', createdAt: date, updatedAt: date, language: 'en' },
        script: {
          promptVersion: 'script-v1',
          status: 'approved',
          scenes: [{ ...scene, draft: scene }],
        },
        timeline: { fps: 30, durationInFrames: 180, tracks: [] },
        settings: { format: '9:16' },
      }),
    );
    const source = join(home.dir, 'Local-tree.svg');
    writeFileSync(
      source,
      '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="30" fill="#547360"/></svg>',
    );
    await stubOpenDialog(app, source);
    await page.getByTestId('nav-projects').click();
    await page.getByLabel('Open saved script').selectOption(file);
    await page.getByTestId('flow-step-2').click();
    await page.getByRole('button', { name: 'Import from device' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Choose files or ZIPs' }).click();
    await dialog.getByRole('checkbox', { name: 'Local-tree.svg' }).check();
    await dialog.getByRole('button', { name: /Review 1/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect(
      page.locator('.vm-script__request').getByText('Assigned', { exact: true }),
    ).toBeVisible();
    expect(
      JSON.parse(readFileSync(file, 'utf8')).script.scenes[0].draft.matches[0].id,
    ).toBeGreaterThan(0);
  } finally {
    await app.close();
    home.cleanup();
  }
});
