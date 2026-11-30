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
  app = spawn(
    process.execPath,
    [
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
  page = browser.contexts()[0].pages()[0];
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
  await button('flow-format').selectOption('1:1');
  await page.locator('input[type=number]').fill('6');
  await button('flow-estimate').click();
  await button('flow-generate').click();
  await expect(button('flow-approve')).toBeVisible();
  await expect(button('flow-step-3')).toBeDisabled();
  const calls = () =>
    page.evaluate(async () => (await globalThis.window.voxmotion.aiState()).data.history.length);
  const scripted = await calls();
  await button('flow-step-0').click();
  await expect(button('flow-topic')).toHaveValue('Urban trees');
  await expect(button('flow-format')).toBeDisabled();
  await button('flow-estimate').click();
  await button('flow-approve').click();
  await button('flow-step-2').click();
  await stop();
  await start();
  await button('nav-projects').click();
  await expect(button('flow-step-2')).toHaveAttribute('aria-current', 'step');
  expect(await calls()).toBe(scripted);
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
  const screenshot = await editTimeline(page, home);
  await button('flow-step-5').click();
  await button('flow-export').click();
  const output = page
    .getByRole('button', { name: /\.mp4$/i })
    .filter({ hasText: /[/\\].+\.mp4$/i });
  await expect(output).toBeVisible({ timeout: 180000 });
  const path = await output.innerText();
  await compareFrame(path, screenshot);
  await benchmarkTimeline(page);
  expect(path).toMatch(/1x1\.mp4$/);
  expect(readFileSync(path).subarray(4, 8).toString()).toBe('ftyp');
  expect(await calls()).toBe(voiced);
  const picker = page
    .getByRole('combobox')
    .filter({ has: page.locator('option[value$="project.json"]') });
  await picker.selectOption('');
  await button('flow-topic').fill('Automatic first cut');
  await page.getByRole('checkbox').check();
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
  console.log('Mock main flow passed:', path);
} finally {
  await stop();
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
