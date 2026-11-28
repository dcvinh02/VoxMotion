import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

it('rejects a production bundle importing a developmental module', () => {
  const root = resolve('.');
  const dir = mkdtempSync(join(root, '.release-guard-'));
  try {
    const config = join(dir, 'vite.config.ts');
    const original = readFileSync(join(root, 'electron.vite.config.ts'), 'utf8');
    writeFileSync(
      config,
      original
        .replaceAll('__dirname', JSON.stringify(root))
        .replace(
          'index: resolve(' + JSON.stringify(root) + ", 'src/main/index.ts')",
          'index: resolve(' + JSON.stringify(root) + ", 'src/main/dev/providerMock.ts')",
        ),
    );
    let output = '';
    try {
      execFileSync(
        process.execPath,
        [
          join(root, 'node_modules/electron-vite/bin/electron-vite.js'),
          'build',
          '--config',
          config,
          '--outDir',
          join(dir, 'out'),
        ],
        { cwd: root, stdio: 'pipe', encoding: 'utf8' },
      );
    } catch (error) {
      output = String((error as { stderr?: unknown }).stderr);
    }
    expect(output).toMatch(/Release imports development-only module:.*[/\\]dev[/\\]/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 20_000);
