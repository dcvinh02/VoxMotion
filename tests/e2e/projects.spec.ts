import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createDemoProject } from '../../src/core/project/demo';
import { dataFolderOf, launchApp, makeDataDir, stubOpenDialog } from './helpers';

test('packages a project, imports it into another data folder, and restores it from Trash', async () => {
  const source = makeDataDir();
  const receiver = makeDataDir();
  const first = await launchApp(source.dir, 'en');
  let second: Awaited<ReturnType<typeof launchApp>> | undefined;
  try {
    const folder = '2026-11-29_script-11111111-1111-4111-8111-111111111111';
    const projectDir = join(dataFolderOf(source.dir), 'projects', folder);
    const portable = join(source.dir, 'portable');
    mkdirSync(projectDir, { recursive: true });
    mkdirSync(portable);
    const project = createDemoProject('1:1');
    project.meta.title = 'Project transfer fixture';
    project.script.promptVersion = 'script-v1';
    for (const asset of project.assets) {
      const path = join(projectDir, asset.file);
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, asset.id);
    }
    writeFileSync(join(projectDir, 'project.json'), JSON.stringify(project));
    await stubOpenDialog(first.app, portable);
    await first.page.getByTestId('nav-projects').click();
    await first.page.getByRole('button', { name: 'Package project' }).click();
    const bundle = join(portable, folder + '-VoxMotion');
    await expect
      .poll(() => {
        try {
          return JSON.parse(readFileSync(join(bundle, 'project.json'), 'utf8')).meta.title;
        } catch {
          return '';
        }
      })
      .toBe(project.meta.title);

    second = await launchApp(receiver.dir, 'en');
    const page = second.page;
    await stubOpenDialog(second.app, bundle);
    await page.getByTestId('nav-projects').click();
    await page.getByRole('button', { name: 'Open project package' }).click();
    await expect(page.getByRole('heading', { name: project.meta.title, level: 1 })).toBeVisible();
    const file = await page.getByLabel('Open saved script').inputValue();
    const reopened = JSON.parse(readFileSync(file, 'utf8'));
    expect(file.startsWith(dataFolderOf(receiver.dir))).toBe(true);
    expect(reopened.timeline).toEqual(project.timeline);
    for (const asset of project.assets)
      expect(readFileSync(join(file, '..', asset.file), 'utf8')).toBe(asset.id);

    await page.getByRole('button', { name: 'Manage projects' }).click();
    const grid = page.locator('.vm-project-grid');
    await grid.locator('.vm-project-grid__actions').getByRole('button', { name: 'Trash' }).click();
    await grid.getByRole('button', { name: 'Trash', exact: true }).click();
    await grid.getByRole('button', { name: 'Restore' }).click();
    await grid.getByRole('button', { name: 'Projects', exact: true }).click();
    await expect(grid.getByRole('heading', { name: project.meta.title })).toBeVisible();
  } finally {
    await second?.app.close();
    await first.app.close();
    receiver.cleanup();
    source.cleanup();
  }
});
