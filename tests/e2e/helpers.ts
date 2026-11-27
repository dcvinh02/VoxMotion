import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';

const ROOT = resolve(__dirname, '../..');

export interface LaunchedApp {
  app: ElectronApplication;
  page: Page;
}

/**
 * A throw-away home for one test: the Electron profile goes to <dir>/profile and the default
 * data folder to <dir>/VoxMotion, so tests never touch real user data.
 */
export function makeDataDir(): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'voxmotion-e2e-'));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

export const dataFolderOf = (home: string) => join(home, 'VoxMotion');

/** Starts the built app (run `npm run build` first). `lang` stands in for the OS language. */
export async function launchApp(home: string, lang: 'vi' | 'en' = 'vi'): Promise<LaunchedApp> {
  const env = { ...process.env, VOXMOTION_HOME: home } as Record<string, string>;
  delete env.ELECTRON_RENDERER_URL;
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({
    args: [join(ROOT, 'out/main/index.js'), `--lang=${lang}`],
    cwd: ROOT,
    env,
  });
  const page = await app.firstWindow();
  await page.waitForSelector('[data-testid="sidebar"]');
  return { app, page };
}

/** Makes the next native folder picker return `folder`. */
export async function stubOpenDialog(app: ElectronApplication, folder: string): Promise<void> {
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [path],
    })) as typeof dialog.showOpenDialog;
  }, folder);
}

/** Makes the next native save dialog return `file`. */
export async function stubSaveDialog(app: ElectronApplication, file: string): Promise<void> {
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = (async () => ({
      canceled: false,
      filePath: path,
    })) as typeof dialog.showSaveDialog;
  }, file);
}

export const LOG_SHORTCUT = process.platform === 'darwin' ? 'Meta+Shift+L' : 'Control+Shift+L';
