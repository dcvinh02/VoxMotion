#!/usr/bin/env node
/**
 * Puts everything the renderer needs at run time into build/render-runtime/<platform>-<arch>:
 * Chrome Headless Shell (downloaded once here, at build time). The packaged app ships this folder,
 * so rendering never downloads anything. FFmpeg comes from @remotion/compositor-* (unpacked from asar).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { ensureBrowser } from '@remotion/renderer';

const root = join(import.meta.dirname, '..');
const target = `${process.platform}-${process.arch}`;
const outDir = join(root, 'build', 'render-runtime', target);
const manifestFile = join(outDir, 'manifest.json');
const remotionVersion = JSON.parse(
  readFileSync(join(root, 'node_modules', 'remotion', 'package.json'), 'utf8'),
).version;

const status = await ensureBrowser({ logLevel: 'error' });
if (status.type !== 'local-puppeteer-browser')
  throw new Error(`Unexpected browser source: ${status.type}`);
const executable = status.path;
// The browser folder is the one containing the executable (chrome-headless-shell-<platform>).
const browserDir = dirname(executable);

if (existsSync(manifestFile)) {
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  if (
    manifest.remotionVersion === remotionVersion &&
    existsSync(join(outDir, manifest.browserExecutable))
  ) {
    console.log(`prepare-render-runtime: up to date (${target})`);
    process.exit(0);
  }
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
cpSync(browserDir, join(outDir, 'browser'), { recursive: true, verbatimSymlinks: true });
const browserExecutable = join('browser', relative(browserDir, executable)).split('\\').join('/');
writeFileSync(
  manifestFile,
  `${JSON.stringify({ target, remotionVersion, browserExecutable, preparedAt: new Date().toISOString() }, null, 2)}\n`,
);
console.log(`prepare-render-runtime: OK → ${relative(root, outDir)}`);
