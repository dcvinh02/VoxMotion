import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  LOG_SHORTCUT,
  dataFolderOf,
  launchApp,
  makeDataDir,
  stubOpenDialog,
  stubSaveDialog,
} from './helpers';

const SPEC_LAYOUT = [
  'cache/',
  'demo-projects/',
  'imports/',
  'library/',
  'library/audio/',
  'library/audio/ambience/',
  'library/audio/music/',
  'library/audio/sfx/',
  'library/audio/voice/',
  'library/fonts/',
  'library/images/',
  'library/library.db',
  'library/maps/',
  'library/text-styles/',
  'library/thumbnails/',
  'logs/',
  'projects/',
  'settings.json',
];

function tree(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      const isDir = statSync(full).isDirectory();
      out.push(relative(dir, full).split('\\').join('/') + (isDir ? '/' : ''));
      if (isDir) walk(full);
    }
  };
  walk(dir);
  return out;
}

/** Bytes of every file under `dir`, as text. */
function allText(dir: string): string {
  return tree(dir)
    .filter((p) => !p.endsWith('/'))
    .map((p) => readFileSync(join(dir, p)).toString('utf8'))
    .join('\n');
}

const FAKE_KEY = 'sk-ant-api03-E2eFakeKeyAbCdEfGhIjKlMnOp';

test('first start creates the data folder with the SPEC layout', async () => {
  const home = makeDataDir();
  const { app } = await launchApp(home.dir, 'en');
  try {
    const dataDir = dataFolderOf(home.dir);
    const entries = tree(dataDir);
    for (const entry of SPEC_LAYOUT) expect(entries).toContain(entry);
    expect(entries).toContain('logs/voxmotion-log.db');
    expect(entries).toContain('logs/voxmotion.log');
    expect(readFileSync(join(dataDir, 'logs/voxmotion.log'), 'utf8')).toContain('"app started"');
  } finally {
    await app.close();
    home.cleanup();
  }
});

test('the hidden Logs tab: shortcut, filters, details, export and delete', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await expect(page.getByTestId('nav-logs')).toHaveCount(0);
    await page.getByTestId('nav-library').click();
    await page.keyboard.press(LOG_SHORTCUT);
    await expect(page.getByTestId('page-logs')).toBeVisible();
    const table = page.getByTestId('logs-table');
    await expect(table.getByText('app started')).toBeVisible();
    await expect(table.getByText('open page').first()).toBeVisible();

    // Every kind of event the interface can send is recorded.
    await page.evaluate(() => {
      for (const category of ['action', 'ai', 'render', 'export', 'library', 'system'] as const) {
        window.voxmotion.log({
          category,
          message: `e2e ${category} event`,
          projectId: 'e2e-project',
          durationMs: 1200,
        });
      }
    });
    await page.getByTestId('filter-category-render').click();
    await expect(table.getByText('e2e render event')).toBeVisible();
    await expect(table.getByText('e2e ai event')).toHaveCount(0);
    await page.getByTestId('filter-category-render').click();

    await page.getByTestId('logs-search').fill('E2E AI');
    await expect(table.getByRole('row')).toHaveCount(2);
    await table.getByText('e2e ai event').click();
    const details = page.getByRole('dialog', { name: 'Event details' });
    await expect(details).toContainText('e2e-project');
    await expect(details).toContainText('1.2 seconds');
    await page.keyboard.press('Escape');

    const exportFile = join(home.dir, 'exported.jsonl');
    await stubSaveDialog(app, exportFile);
    await page.getByTestId('logs-export').click();
    await page.getByTestId('logs-export-option-jsonl').click();
    await expect(page.getByRole('heading', { name: 'Logs exported' })).toBeVisible();
    const lines = readFileSync(exportFile, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({ category: 'ai', message: 'e2e ai event' });

    await page.getByTestId('logs-search').fill('');
    await page.getByTestId('logs-clear').click();
    await page.getByTestId('logs-clear-option-all').click();
    await page.getByTestId('confirm-accept').click();
    await expect(page.getByRole('heading', { name: 'Old logs deleted' })).toBeVisible();
    await expect(table.getByText('e2e ai event')).toHaveCount(0);

    // The same shortcut hides the tab again.
    await page.keyboard.press(LOG_SHORTCUT);
    await expect(page.getByTestId('nav-logs')).toHaveCount(0);
    await expect(page.getByTestId('page-home')).toBeVisible();
  } finally {
    await app.close();
    home.cleanup();
  }
});

test('an API key never reaches the log files', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    await page.evaluate((key) => {
      window.voxmotion.log({
        level: 'error',
        category: 'ai',
        message: `request failed with key ${key}`,
        data: {
          apiKey: key,
          headers: { Authorization: `Bearer ${key}` },
          url: `https://api.test/v1?key=${key}`,
        },
      });
    }, FAKE_KEY);
    await page.getByTestId('nav-settings').click();
    await page.getByTestId('toggle-log-tab').click();
    await page.getByTestId('nav-logs').click();
    await page
      .getByTestId('page-logs')
      .getByText(/request failed with key/)
      .click();
    await expect(page.getByTestId('log-details')).toContainText('[redacted]');
    await expect(page.getByTestId('log-details')).not.toContainText(FAKE_KEY);
  } finally {
    await app.close();
  }
  try {
    const logsDir = join(dataFolderOf(home.dir), 'logs');
    expect(readdirSync(logsDir).length).toBeGreaterThan(0);
    expect(allText(logsDir)).not.toContain(FAKE_KEY);
    expect(allText(logsDir)).toContain('request failed with key [redacted]');
  } finally {
    home.cleanup();
  }
});

test('moving the data folder keeps every file and is remembered', async () => {
  const home = makeDataDir();
  const oldDir = dataFolderOf(home.dir);
  const newDir = join(home.dir, 'External Drive', 'VoxMotion data');
  try {
    const first = await launchApp(home.dir, 'vi');
    // A project and a library file the user made before moving.
    mkdirSync(join(oldDir, 'projects', 'xe-dap'), { recursive: true });
    writeFileSync(join(oldDir, 'projects', 'xe-dap', 'project.json'), '{"title":"Lịch sử xe đạp"}');
    writeFileSync(join(oldDir, 'library', 'images', 'nha.svg'), '<svg/>');
    mkdirSync(newDir, { recursive: true });

    await first.page.getByTestId('nav-settings').click();
    await expect(first.page.getByTestId('data-dir')).toHaveText(oldDir);
    await stubOpenDialog(first.app, newDir);
    await first.page.getByTestId('data-change').click();
    const confirm = first.page.getByRole('dialog', { name: 'Chuyển dữ liệu sang chỗ mới?' });
    await expect(confirm).toContainText(newDir);
    await confirm.getByRole('button', { name: 'Chuyển dữ liệu' }).click();
    await expect(first.page.getByRole('heading', { name: 'Đã chuyển dữ liệu' })).toBeVisible({
      timeout: 20_000,
    });
    await expect(first.page.getByTestId('data-dir')).toHaveText(newDir);
    await first.app.close();

    expect(existsSync(oldDir)).toBe(false);
    expect(readFileSync(join(newDir, 'projects', 'xe-dap', 'project.json'), 'utf8')).toContain(
      'Lịch sử xe đạp',
    );
    expect(readFileSync(join(newDir, 'library', 'images', 'nha.svg'), 'utf8')).toBe('<svg/>');
    for (const entry of SPEC_LAYOUT) expect(tree(newDir)).toContain(entry);
    expect(readFileSync(join(newDir, 'logs', 'voxmotion.log'), 'utf8')).toContain(
      'data folder moved',
    );

    // After a restart the app uses the new place.
    const second = await launchApp(home.dir, 'vi');
    await second.page.getByTestId('nav-settings').click();
    await expect(second.page.getByTestId('data-dir')).toHaveText(newDir);
    await second.app.close();
    expect(existsSync(oldDir)).toBe(false);
  } finally {
    home.cleanup();
  }
});
