import { editTimeline, compareFrame, benchmarkTimeline } from './test-timeline.mjs';
// Run against the development app so the release bundle can keep excluding MockProvider.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
const home = mkdtempSync(join(tmpdir(), 'vox-main-flow-'));
const testApp = join(home, 'app');
const out = join(testApp, 'out');
mkdirSync(out, { recursive: true });
writeFileSync(
  join(testApp, 'package.json'),
  JSON.stringify({ name: 'voxmotion-flow-test', main: 'out/main/index.js' }),
);
for (const [source, target] of [
  ['build', join(testApp, 'build')],
  ['node_modules', join(testApp, 'node_modules')],
  ['out/remotion-bundle', join(out, 'remotion-bundle')],
])
  symlinkSync(resolve(source), target, 'junction');
const portProbe = createServer();
portProbe.listen(0, '127.0.0.1');
await once(portProbe, 'listening');
const port = portProbe.address().port;
await new Promise((resolve) => portProbe.close(resolve));
let app, browser, page;
async function start() {
  const executable = process.env.VOXMOTION_QA_EXECUTABLE;
  app = spawn(
    executable || process.execPath,
    executable
      ? ['--remote-debugging-port=' + port, '--proxy-server=http://127.0.0.1:9']
      : [
          'node_modules/electron-vite/bin/electron-vite.js',
          'dev',
          '--outDir',
          out,
          '--remoteDebuggingPort',
          String(port),
        ],
    {
      env: { ...process.env, ELECTRON_ENTRY: testApp, VOXMOTION_HOME: home, VOXMOTION_MOCK: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let log = '';
  app.stdout.on('data', (b) => {
    log += b;
  });
  app.stderr.on('data', (b) => {
    log += b;
  });

  let endpoint;
  for (let i = 0; i < 200 && !endpoint; i++) {
    await delay(100);
    endpoint = log.match(/DevTools listening on (ws:\/\/[^\s]+)/)?.[1];
  }
  if (!endpoint) throw Error(log);
  browser = await chromium.connectOverCDP(endpoint);
  const context = browser.contexts()[0];
  page = context.pages()[0] ?? (await context.waitForEvent('page', { timeout: 20000 }));
  page.setDefaultTimeout(20000);
}
async function stop() {
  if (browser) {
    const cdp = await browser.newBrowserCDPSession().catch(() => null);
    await cdp?.send('Browser.close').catch(() => {});
    await browser.close();
  }
  browser = undefined;
  if (!app) return;
  app.kill();
  if (app.exitCode === null && app.signalCode === null)
    await Promise.race([once(app, 'exit'), delay(3000)]);
}
try {
  await start();
  const button = (id) => page.getByTestId(id);
  await button('nav-projects').click();
  await button('flow-topic').fill('Urban trees');
  // Duration is entered in seconds.
  await page.locator('.vm-script__idea input[type=number]').fill('6');
  await button('flow-estimate').click();
  await button('flow-generate').click();
  await expect(button('flow-approve')).toBeVisible();
  await expect(button('flow-step-3')).toBeDisabled();
  const calls = () =>
    page.evaluate(async () => (await globalThis.window.voxmotion.aiState()).data.history.length);
  const scripted = await calls();
  await button('flow-step-0').click();
  await expect(button('flow-topic')).toHaveValue('Urban trees');
  await button('flow-format-1x1').click();
  await button('flow-estimate').click();
  await button('flow-approve').click();
  await button('flow-step-2').click();
  await stop();
  await start();
  await button('nav-projects').click();
  await expect(button('flow-step-2')).toHaveAttribute('aria-current', 'step');
  expect(await calls()).toBe(scripted);
  const request = page.locator('.vm-script__request').first();
  await request.getByRole('button', { name: 'Nhập từ máy' }).click();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Chọn tệp hoặc ZIP' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await request.getByRole('button', { name: 'Vẽ hình bằng AI' }).click();
  const pickerDialog = page.getByRole('dialog');
  await pickerDialog.locator('summary').click();
  await pickerDialog.getByRole('button', { name: 'Báo giá', exact: true }).click();
  await pickerDialog
    .getByRole('button', { name: /Tạo lại/ })
    .first()
    .click();
  await pickerDialog.getByRole('button', { name: 'Chọn vào hàng chờ duyệt' }).first().click();
  await expect(request.getByText('Chờ duyệt', { exact: true })).toBeVisible();
  await pickerDialog.getByRole('checkbox', { name: /cây-xanh-tree/ }).check();
  await pickerDialog.getByRole('button', { name: /Duyệt 1/ }).click();
  await expect(pickerDialog).toHaveCount(0);
  await expect(request.getByText('Đã có', { exact: true })).toBeVisible();
  const fixtureDir = join(home, 'VoxMotion/library/images/animals');
  mkdirSync(fixtureDir, { recursive: true });
  writeFileSync(
    join(fixtureDir, 'Scene-picker.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="30" fill="#5b7462"/></svg>',
  );
  await page.evaluate(async () => {
    const api = globalThis.window.voxmotion;
    await api.libraryIndex();
    const asset = (await api.librarySearch({ text: 'Scene picker' })).items.find((item) =>
      item.path.endsWith('/Scene-picker.svg'),
    );
    await api.libraryReview(asset.id, 'approved');
  });
  await request.getByRole('button', { name: 'cây xanh tree' }).click();
  await pickerDialog.getByRole('textbox').fill('Scene picker');
  await pickerDialog.getByRole('button', { name: /Scene-picker/i }).click();
  await expect(request.getByText('Scene-picker', { exact: true })).toBeVisible();
  await button('flow-accept-assets').click();
  await button('flow-voice').click();
  await button('flow-confirm').click();
  await expect(button('flow-step-4')).toHaveAttribute('aria-current', 'step', { timeout: 30000 });
  const voiced = await calls();
  await button('flow-step-3').click();
  await button('flow-voice').click();
  await button('flow-confirm').click();
  await expect(button('flow-step-4')).toHaveAttribute('aria-current', 'step');
  expect(await calls()).toBe(voiced);
  const kraft = () =>
    page.locator('.vm-tl-inspector').getByRole('button', { name: 'kraft', exact: true });
  await kraft().click();
  const checkpoint =
    (await page.evaluate(() => globalThis.localStorage.getItem('flow-file'))) + '.cut';
  await expect
    .poll(() => {
      try {
        return JSON.parse(readFileSync(checkpoint, 'utf8')).settings.paper;
      } catch {
        return '';
      }
    })
    .toBe('kraft');
  const browserCdp = await browser.newBrowserCDPSession();
  const processes = await browserCdp.send('SystemInfo.getProcessInfo');
  const main = processes.processInfo.find((info) => info.type === 'browser');
  expect(main?.id).toBeGreaterThan(0);
  process.kill(main.id, 'SIGKILL');
  browser = undefined;
  await stop();
  await start();
  await button('nav-projects').click();
  await expect(button('flow-step-4')).toHaveAttribute('aria-current', 'step');
  await expect(kraft()).toHaveAttribute('aria-pressed', 'true');
  await button('cut-undo').click();
  await expect(kraft()).toHaveAttribute('aria-pressed', 'false');
  const screenshot = await editTimeline(page, home);
  await button('flow-step-5').click();
  await button('flow-export').click();
  const output = page
    .getByRole('button', { name: /\.mp4$/i })
    .filter({ hasText: /[/\\].+\.mp4$/i });
  await expect(output).toBeVisible({ timeout: 180000 });
  const path = await output.innerText();
  await compareFrame(path, screenshot);
  const queued = await page.evaluate(() =>
    globalThis.window.voxmotion.exportQueue({
      action: 'add',
      file: globalThis.localStorage.getItem('flow-file'),
      template: 'queue-{preset}',
      collision: 'number',
      presets: [
        {
          name: 'fixture',
          ratio: 'custom',
          width: 320,
          height: 240,
          resolution: 720,
          fps: 24,
          format: 'mp4',
          codec: 'h264',
          quality: 22,
          videoKbps: 0,
          audioKbps: 128,
          lufs: -14,
          subtitles: 'sidecar',
        },
      ],
    }),
  );
  expect(queued.ok).toBe(true);
  const jobId = queued.data.rows.at(-1).id;
  await expect
    .poll(
      () =>
        page.evaluate(async (id) => {
          const state = await globalThis.window.voxmotion.exportQueue({ action: 'list' });
          const row = state.data.rows.find((item) => item.id === id);
          return row.error || row.status;
        }, jobId),
      { timeout: 180000 },
    )
    .toBe('done');
  expect(readFileSync(queued.data.rows.at(-1).output).subarray(4, 8).toString()).toBe('ftyp');
  await benchmarkTimeline(page);
  expect(path).toMatch(/1x1\.mp4$/);
  expect(readFileSync(path).subarray(4, 8).toString()).toBe('ftyp');
  expect(await calls()).toBe(voiced);
  const picker = page
    .getByRole('combobox')
    .filter({ has: page.locator('option[value$="project.json"]') });
  await page.evaluate(async () => {
    const first = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Fixture Default',
      contacts: [],
      callToAction: '',
      color: '#546c70',
      font: 'serif',
      watermark: { position: 'top-right', opacity: 0.6 },
      opening: '',
      closing: '',
    };
    const second = {
      ...first,
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Fixture Export',
      opening: 'Opening Fixture',
      closing: 'Closing Fixture',
    };
    await globalThis.window.voxmotion.updateSettings({
      brands: { profiles: [first, second], defaultId: first.id },
    });
  });
  await page.evaluate(() =>
    globalThis.window.voxmotion.updateSettings({
      social: {
        enabled: true,
        platforms: ['YouTube'],
        language: 'en',
        tone: 'Informative',
        length: 'short',
        hashtagCount: 2,
        fixedHashtags: ['#fixture'],
        emoji: false,
        cover: true,
      },
    }),
  );
  await button('nav-home').click();
  await button('nav-projects').click();
  await picker.selectOption('');
  await button('flow-topic').fill('Automatic first cut');
  await page
    .getByLabel('Thương hiệu', { exact: true })
    .selectOption('22222222-2222-4222-8222-222222222222');
  await button('flow-auto').click();
  await expect(button('flow-auto')).toHaveAttribute('aria-checked', 'true');
  await button('flow-estimate').click();
  await button('flow-generate').click();
  await expect(button('flow-step-3')).toBeDisabled();
  await button('flow-approve').click();
  await expect(button('flow-step-3')).toHaveAttribute('aria-current', 'step');
  await button('flow-confirm').click();
  await expect(button('flow-step-5')).toHaveAttribute('aria-current', 'step', { timeout: 30000 });
  await expect(output).toBeVisible({ timeout: 180000 });
  expect(
    readFileSync(await output.innerText())
      .subarray(4, 8)
      .toString(),
  ).toBe('ftyp');
  const branded = JSON.parse(
    readFileSync(join(await output.innerText(), '..', '..', 'project.json'), 'utf8'),
  );
  expect(branded.settings.brand.name).toBe('Fixture Export');
  expect(branded.exports.at(-1).durationInFrames).toBe(
    branded.timeline.durationInFrames + branded.timeline.fps * 6,
  );
  const stem = (await output.innerText()).replace(/\.mp4$/i, '');
  expect(readFileSync(stem + '-post-youtube.txt', 'utf8')).toContain('#fixture');
  const cover = readFileSync(stem + '-post-youtube.png');
  expect([cover.readUInt32BE(16), cover.readUInt32BE(20)]).toEqual([1280, 720]);
  const postFile = await page.evaluate(() => globalThis.localStorage.getItem('flow-file'));
  const regenerated = await page.evaluate(async (file) => {
    const api = globalThis.window.voxmotion;
    const current = await api.scriptEdit(file, { action: 'open' });
    const quote = await api.scriptEdit(file, { action: 'postQuote' });
    return api.scriptEdit(file, {
      action: 'postGenerate',
      revision: current.data.project.revision,
      approvedUsd: quote.data.usd,
    });
  }, postFile);
  expect(regenerated.ok).toBe(true);
  expect(regenerated.data.project.posts[0].platform).toBe('YouTube');
  console.log('Mock main flow passed:', path);
} finally {
  await stop();
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
