// Audit the installed resources, including files inside Electron's archive.
import { listPackage, extractFile } from '@electron/asar';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
const root = process.argv[2];
if (!root || !existsSync(join(root, 'app.asar')))
  throw new Error('Expected an installed resources directory');
const runtime = JSON.parse(readFileSync(join(root, 'render-runtime', 'manifest.json'), 'utf8'));
const target = process.argv[3] ?? process.platform + '-' + process.arch;
if (
  runtime.target !== target ||
  !existsSync(join(root, 'render-runtime', runtime.browserExecutable))
)
  throw new Error('Missing or incorrect offline browser for ' + target);
const compositor = target === 'win32-x64' ? 'win32-x64-msvc' : target;
const ffmpeg = join(
  root,
  'app.asar.unpacked',
  'node_modules',
  '@remotion',
  'compositor-' + compositor,
  target.startsWith('win32') ? 'ffmpeg.exe' : 'ffmpeg',
);
if (!existsSync(ffmpeg) || !existsSync(join(root, 'remotion-bundle', 'index.html')))
  throw new Error('Missing offline render engine for ' + target);
const asar = join(root, 'app.asar');
const privateDirectory = /(^|[/\\])(starter-library|demo-projects|qa-out)([/\\]|$)/i;
function check(path, read) {
  if (privateDirectory.test(path)) throw new Error('Private directory in installer: ' + path);
  if (/^(out|remotion-bundle)[/\\]/.test(path) && /\.(js|map|json|html|css)$/.test(path)) {
    const data = read().toString();
    if (
      data.includes('__VOXMOTION_DEV_ONLY__') ||
      /(?:\/Users\/|[A-Z]:[\\/]+Users[\\/]+)[^\s"'/\\]+[\\/]/.test(data)
    )
      throw new Error('Development marker or home path in ' + path);
  }
}
for (const path of listPackage(asar)) {
  const entry = path.slice(1);
  check(entry.replaceAll('\\', '/'), () => extractFile(asar, entry));
}
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    check(relative(root, file), () => readFileSync(file));
    if (entry.isDirectory()) walk(file);
  }
}
walk(root);
console.log('Installed resources passed the release audit.');
