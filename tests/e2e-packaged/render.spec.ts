import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { getVideoMetadata } from '@remotion/renderer';
import { makeDataDir } from '../e2e/helpers';

const ROOT = resolve(__dirname, '../..');
const VERSION = (
  JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }
).version;

/** The executable produced by `electron-builder --dir` on this machine. */
function packagedExecutable(): string {
  if (process.env.VOXMOTION_INSTALLED_EXE) return process.env.VOXMOTION_INSTALLED_EXE;
  const base = join(ROOT, 'release', VERSION);
  const candidates =
    process.platform === 'darwin'
      ? ['mac-arm64', 'mac', 'mac-universal'].map((d) =>
          join(base, d, 'VoxMotion.app', 'Contents', 'MacOS', 'VoxMotion'),
        )
      : process.platform === 'win32'
        ? [
            join(base, 'win-unpacked', 'VoxMotion.exe'),
            join(base, 'win-arm64-unpacked', 'VoxMotion.exe'),
          ]
        : [join(base, 'linux-unpacked', 'voxmotion')];
  const found = candidates.find((c) => existsSync(c));
  if (!found)
    throw new Error(
      `Packaged app not found. Run "npm run package" first. Looked in: ${candidates.join(', ')}`,
    );
  return found;
}

async function launchPackaged(home: string): Promise<{ app: ElectronApplication; page: Page }> {
  const env = { ...process.env, VOXMOTION_HOME: home } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  const app = await electron.launch({
    executablePath: packagedExecutable(),
    args: ['--lang=en'],
    env,
  });
  const page = await app.firstWindow();
  await page.waitForSelector('[data-testid="sidebar"]');
  await page.getByTestId('nav-settings').click();
  return { app, page };
}

const demoDir = (home: string) => {
  const root = join(home, 'VoxMotion', 'demo-projects');
  const [name] = readdirSync(root);
  return join(root, name ?? '');
};

const renderTemp = (home: string) => join(home, 'VoxMotion', 'cache', 'render-tmp');

test('the packaged app renders the demo in every format, offline', async () => {
  const home = makeDataDir();
  const { app, page } = await launchPackaged(home.dir);
  try {
    const sizes = {
      '9:16': [1080, 1920],
      '16:9': [1920, 1080],
      '1:1': [1080, 1080],
      '4:5': [1080, 1350],
    } as const;
    const names = {
      '9:16': 'Vertical',
      '16:9': 'Landscape',
      '1:1': 'Square',
      '4:5': 'Portrait',
    } as const;
    for (const format of Object.keys(sizes) as (keyof typeof sizes)[]) {
      await page.getByRole('radio', { name: `${names[format]} ${format}` }).click();
      await page.getByTestId('render-start').click();
      const done = page.getByRole('heading', { name: 'Sample video rendered' });
      await expect(done).toBeVisible({ timeout: 10 * 60_000 });
      await page.getByRole('button', { name: 'Close notification' }).first().click();
      // Finished tasks leave the task center by themselves; do not wait for that.
      const clear = page.getByRole('button', { name: 'Clear finished' });
      if (await clear.isVisible()) await clear.click();

      const file = join(demoDir(home.dir), 'exports', `video-${format.replace(':', 'x')}.mp4`);
      const meta = await getVideoMetadata(file, { logLevel: 'error' });
      expect([meta.width, meta.height]).toEqual(sizes[format]);
      expect(Math.abs((meta.durationInSeconds ?? 0) - 10)).toBeLessThanOrEqual(1 / 30 + 0.001);
      expect(meta.audioCodec).toBe('aac');
    }
    const dir = demoDir(home.dir);
    for (const entry of ['project.json', 'assets/demo-music.wav', 'run-log.jsonl']) {
      expect(existsSync(join(dir, entry))).toBe(true);
    }
    const project = JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')) as {
      exports: unknown[];
    };
    expect(project.exports).toHaveLength(4);
    expect(readdirSync(renderTemp(home.dir))).toEqual([]);
  } finally {
    await app.close();
    home.cleanup();
  }
});

test('cancelling a packaged render leaves no files behind', async () => {
  const home = makeDataDir();
  const { app, page } = await launchPackaged(home.dir);
  try {
    await page.getByTestId('render-start').click();
    const center = page.getByTestId('task-center');
    await expect(center.getByTestId('task-percent')).toHaveText(/^([2-9]\d)%$/, {
      timeout: 5 * 60_000,
    });
    await center.getByTestId('task-cancel').click();
    await expect(center.getByTestId('task')).toHaveAttribute('data-status', 'cancelled');
    // The worker stops; its partial video and temporary folder are removed.
    await expect
      .poll(() => readdirSync(join(demoDir(home.dir), 'exports')), { timeout: 20_000 })
      .toEqual([]);
    await expect
      .poll(() => (existsSync(renderTemp(home.dir)) ? readdirSync(renderTemp(home.dir)) : []), {
        timeout: 20_000,
      })
      .toEqual([]);
    expect(readFileSync(join(demoDir(home.dir), 'run-log.jsonl'), 'utf8')).toContain(
      'render cancelled',
    );
  } finally {
    await app.close();
    home.cleanup();
  }
});

test('a clean install starts empty, accepts skipping keys and remembers setup', async () => {
  const home = makeDataDir();
  let instance = await launchPackaged(home.dir);
  try {
    await instance.page.getByTestId('nav-home').click();
    const wizard = instance.page.getByRole('region', { name: 'First-time setup' });
    await expect(wizard).toBeVisible();
    const items = await instance.page.evaluate(() => window.voxmotion.librarySearch({}));
    expect(items.items).toHaveLength(0);
    await wizard.getByRole('button', { name: 'Continue', exact: true }).click();
    await wizard.getByRole('button', { name: 'Continue', exact: true }).click();
    await wizard.getByRole('button', { name: 'Continue with this library' }).click();
    await wizard.getByRole('button', { name: 'Create your first video' }).click();
    await expect(instance.page.getByTestId('flow-estimate')).toHaveText('API key required');
    await instance.app.close();
    instance = await launchPackaged(home.dir);
    await instance.page.getByTestId('nav-home').click();
    await expect(instance.page.getByRole('region', { name: 'First-time setup' })).toHaveCount(0);
  } finally {
    await instance.app.close();
    home.cleanup();
  }
});
