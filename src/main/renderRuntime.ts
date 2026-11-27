import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const COMPOSITOR_PACKAGES: Record<string, string> = {
  'darwin-arm64': 'compositor-darwin-arm64',
  'darwin-x64': 'compositor-darwin-x64',
  'win32-x64': 'compositor-win32-x64-msvc',
  'linux-x64': 'compositor-linux-x64-gnu',
  'linux-arm64': 'compositor-linux-arm64-gnu',
};

export interface RenderRuntime {
  bundleDir: string;
  browserExecutable: string | null;
  binariesDirectory: string | null;
  /** Human-readable reasons the runtime is incomplete (empty when ready). */
  missing: string[];
}

/**
 * Where the render pieces live. Packaged: inside the app's resources (shipped, offline).
 * Development: out/remotion-bundle and build/render-runtime from `npm run build`.
 */
export function resolveRenderRuntime(options: {
  packaged: boolean;
  resourcesPath: string;
  projectRoot: string;
  platform?: string;
  arch?: string;
}): RenderRuntime {
  const target = `${options.platform ?? process.platform}-${options.arch ?? process.arch}`;
  const bundleDir = options.packaged
    ? join(options.resourcesPath, 'remotion-bundle')
    : join(options.projectRoot, 'out', 'remotion-bundle');
  const runtimeDir = options.packaged
    ? join(options.resourcesPath, 'render-runtime')
    : join(options.projectRoot, 'build', 'render-runtime', target);
  const missing: string[] = [];
  if (!existsSync(join(bundleDir, 'index.html'))) missing.push(`render bundle (${bundleDir})`);

  let browserExecutable: string | null = null;
  try {
    const manifest = JSON.parse(readFileSync(join(runtimeDir, 'manifest.json'), 'utf8')) as {
      browserExecutable: string;
    };
    browserExecutable = join(runtimeDir, manifest.browserExecutable);
    if (!existsSync(browserExecutable)) missing.push(`browser (${browserExecutable})`);
  } catch {
    missing.push(`render runtime manifest (${runtimeDir})`);
  }

  let binariesDirectory: string | null = null;
  if (options.packaged) {
    const pkg = COMPOSITOR_PACKAGES[target];
    binariesDirectory = pkg
      ? join(options.resourcesPath, 'app.asar.unpacked', 'node_modules', '@remotion', pkg)
      : null;
    if (!binariesDirectory || !existsSync(binariesDirectory))
      missing.push(`FFmpeg binaries (${binariesDirectory})`);
  }
  return { bundleDir, browserExecutable, binariesDirectory, missing };
}
