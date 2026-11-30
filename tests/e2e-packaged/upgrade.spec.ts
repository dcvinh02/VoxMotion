import { _electron as electron, expect, test } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDemoProject } from '../../src/core/project/demo';
import { makeDataDir, stubOpenDialog } from '../e2e/helpers';

test('the replacement install retains the project, media and settings', async () => {
  const previous = process.env.VOXMOTION_PREVIOUS_EXE;
  const current = process.env.VOXMOTION_INSTALLED_EXE;
  test.skip(!previous || !current, 'Requires two installed versions');
  const home = makeDataDir();
  const env = { ...process.env, VOXMOTION_HOME: home.dir } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const launch = (exe: string) => electron.launch({ executablePath: exe, env });
  let app = await launch(previous!);
  try {
    const version = await app.evaluate(({ app }) => app.getVersion());
    const page = await app.firstWindow();
    await page.getByTestId('sidebar').waitFor();
    const folder = join(home.dir, 'portable');
    mkdirSync(folder);
    const project = createDemoProject('1:1');
    project.meta.title = 'Upgrade acceptance';
    project.script.promptVersion = 'script-v1';
    for (const asset of project.assets) {
      const path = join(folder, asset.file);
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, asset.id);
    }
    writeFileSync(join(folder, 'project.json'), JSON.stringify(project));
    await stubOpenDialog(app, folder);
    const result = await page.evaluate(async () => {
      await window.voxmotion.updateSettings({ language: 'en', welcomeDone: true });
      return window.voxmotion.projectAction({ action: 'import' });
    });
    if (!result.ok || !result.data) throw new Error('Project import failed');
    const saved = result.data;
    const before = readFileSync(saved);
    await app.close();
    app = await launch(current!);
    expect(await app.evaluate(({ app }) => app.getVersion())).not.toBe(version);
    const reopened = await app.firstWindow();
    await reopened.getByTestId('sidebar').waitFor();
    const settings = (await reopened.evaluate(() => window.voxmotion.getBootstrap())).settings;
    expect(settings.language).toBe('en');
    expect(settings.welcomeDone).toBe(true);
    await reopened.getByTestId('nav-projects').click();
    await expect(reopened.getByRole('heading', { name: project.meta.title })).toBeVisible();
    expect(readFileSync(saved)).toEqual(before);
    for (const asset of project.assets)
      expect(readFileSync(join(saved, '..', asset.file), 'utf8')).toBe(asset.id);
  } finally {
    await app.close();
    home.cleanup();
  }
});
