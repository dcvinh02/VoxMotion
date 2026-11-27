import { defineConfig } from '@playwright/test';

/** Tests that run the packaged app (release/…), after `npm run package`. */
export default defineConfig({
  testDir: './tests/e2e-packaged',
  timeout: 15 * 60_000,
  expect: { timeout: 20_000 },
  workers: 1,
  retries: 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-packaged' }]]
    : 'list',
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
