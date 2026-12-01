import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, extname, join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { RenderInternals } from '@remotion/renderer';
import {
  BRAND_INTRO_IMAGE_EXTENSIONS,
  BRAND_INTRO_VIDEO_EXTENSIONS,
  brandSettingsPatchSchema,
  brandSettingsSchema,
  defaultBrandSettings,
  type BrandSettings,
  type BrandSettingsPatch,
  type BrandState,
  type RenderBrandConfig,
} from '@core/brand';
import { startAssetServer, type AssetServer } from '../render/assetServer';

const BRAND_FILE = 'brand.json';
const MAX_LOGO_BYTES = 20 * 1024 * 1024;
const MAX_INTRO_BYTES = 250 * 1024 * 1024;

export function brandDirOf(dataDir: string): string {
  return join(dataDir, 'brand');
}

function brandJsonPath(dataDir: string): string {
  return join(brandDirOf(dataDir), BRAND_FILE);
}

function safeBrandFile(dataDir: string, relativeFile: string | null | undefined): string | null {
  if (!relativeFile) return null;
  const dir = brandDirOf(dataDir);
  if (!existsSync(dir)) return null;
  const candidate = resolve(dir, relativeFile);
  const realDir = realpathSync(dir);
  if (!existsSync(candidate)) return null;
  const realCandidate = realpathSync(candidate);
  if (!realCandidate.startsWith(realDir + sep)) return null;
  return realCandidate;
}

export function readBrandSettings(dataDir: string): BrandSettings {
  const path = brandJsonPath(dataDir);
  if (!existsSync(path)) return defaultBrandSettings();
  try {
    const parsed = brandSettingsSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
    // Clear dangling references if the underlying file was deleted manually.
    if (parsed.logo.file && !safeBrandFile(dataDir, parsed.logo.file)) {
      parsed.logo.file = null;
      parsed.logo.enabled = false;
    }
    if (parsed.intro.file && !safeBrandFile(dataDir, parsed.intro.file)) {
      parsed.intro.file = null;
      parsed.intro.kind = null;
      parsed.intro.enabled = false;
    }
    return parsed;
  } catch {
    return defaultBrandSettings();
  }
}

export function writeBrandSettings(dataDir: string, next: BrandSettings): BrandSettings {
  const dir = brandDirOf(dataDir);
  mkdirSync(dir, { recursive: true });
  const checked = brandSettingsSchema.parse({
    ...next,
    updatedAt: new Date().toISOString(),
  });
  const tmp = join(dir, `.brand-${randomUUID()}.tmp`);
  try {
    writeFileSync(tmp, JSON.stringify(checked, null, 2), { flag: 'wx' });
    renameSync(tmp, brandJsonPath(dataDir));
  } finally {
    rmSync(tmp, { force: true });
  }
  return checked;
}

export function updateBrandSettings(dataDir: string, rawPatch: unknown): BrandSettings {
  const patch: BrandSettingsPatch = brandSettingsPatchSchema.parse(rawPatch);
  const current = readBrandSettings(dataDir);
  const next: BrandSettings = {
    ...current,
    logo: {
      ...current.logo,
      ...(patch.logo ?? {}),
      enabled:
        patch.logo?.enabled !== undefined
          ? patch.logo.enabled && Boolean(current.logo.file)
          : current.logo.enabled,
    },
    intro: {
      ...current.intro,
      ...(patch.intro ?? {}),
      enabled:
        patch.intro?.enabled !== undefined
          ? patch.intro.enabled && Boolean(current.intro.file)
          : current.intro.enabled,
    },
    updatedAt: new Date().toISOString(),
  };
  return writeBrandSettings(dataDir, next);
}

export function saveBrandLogoPng(
  dataDir: string,
  pngBuffer: Buffer,
  displayName: string,
  dimensions?: { width?: number; height?: number },
): BrandSettings {
  if (!pngBuffer.length || pngBuffer.length > MAX_LOGO_BYTES) {
    throw new Error('Logo image is empty or exceeds size limit');
  }
  const dir = brandDirOf(dataDir);
  mkdirSync(dir, { recursive: true });
  const current = readBrandSettings(dataDir);
  const fileName = 'logo.png';
  const tmp = join(dir, `.logo-${randomUUID()}.png`);
  try {
    writeFileSync(tmp, pngBuffer, { flag: 'wx' });
    renameSync(tmp, join(dir, fileName));
  } finally {
    rmSync(tmp, { force: true });
  }
  return writeBrandSettings(dataDir, {
    ...current,
    logo: {
      ...current.logo,
      enabled: true,
      file: fileName,
      name: displayName.slice(0, 240),
      width: dimensions?.width,
      height: dimensions?.height,
    },
  });
}

export function clearBrandLogo(dataDir: string): BrandSettings {
  const current = readBrandSettings(dataDir);
  const existing = safeBrandFile(dataDir, current.logo.file);
  if (existing) rmSync(existing, { force: true });
  return writeBrandSettings(dataDir, {
    ...current,
    logo: {
      ...current.logo,
      enabled: false,
      file: null,
      name: '',
      width: undefined,
      height: undefined,
    },
  });
}

export interface ProbedVideoInfo {
  durationSeconds: number;
  width?: number;
  height?: number;
  hasAudio: boolean;
}

export async function probeMediaFile(
  filePath: string,
  binariesDirectory: string | null = null,
): Promise<ProbedVideoInfo> {
  const res = await RenderInternals.callFf({
    bin: 'ffprobe',
    args: [
      '-v',
      'error',
      '-show_entries',
      'format=duration:stream=codec_type,width,height',
      '-of',
      'json',
      filePath,
    ],
    indent: false,
    logLevel: 'error',
    binariesDirectory,
    cancelSignal: undefined,
  });
  const parsed = JSON.parse(res.stdout || '{}') as {
    format?: { duration?: string };
    streams?: { codec_type?: string; width?: number; height?: number }[];
  };
  const streams = parsed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const hasAudio = streams.some((s) => s.codec_type === 'audio');
  const rawDuration = Number(parsed.format?.duration ?? 0);
  if (!Number.isFinite(rawDuration) || rawDuration <= 0.1) {
    throw new Error('Could not read intro video duration');
  }
  return {
    durationSeconds: Math.min(30, Math.max(0.5, Number(rawDuration.toFixed(2)))),
    width: videoStream?.width,
    height: videoStream?.height,
    hasAudio,
  };
}

export async function saveBrandIntroFile(
  dataDir: string,
  sourcePath: string,
  options: {
    binariesDirectory?: string | null;
    rasterizeImage?: (
      filePath: string,
    ) => Promise<{ png: Buffer; width?: number; height?: number }>;
  } = {},
): Promise<BrandSettings> {
  if (!existsSync(sourcePath)) throw new Error('Intro file not found');
  const size = statSync(sourcePath).size;
  if (!size || size > MAX_INTRO_BYTES) throw new Error('Intro file exceeds size limit (250 MB)');

  const ext = extname(sourcePath).toLowerCase().replace(/^\./, '');
  const isImage = (BRAND_INTRO_IMAGE_EXTENSIONS as readonly string[]).includes(ext);
  const isVideo = (BRAND_INTRO_VIDEO_EXTENSIONS as readonly string[]).includes(ext);
  if (!isImage && !isVideo) throw new Error('Unsupported intro file format');

  const dir = brandDirOf(dataDir);
  mkdirSync(dir, { recursive: true });
  const current = readBrandSettings(dataDir);
  // Remove previous intro file if extension changed.
  const oldPath = safeBrandFile(dataDir, current.intro.file);

  if (isImage) {
    const fileName = 'intro.png';
    const dest = join(dir, fileName);
    const tmp = join(dir, `.intro-${randomUUID()}.png`);
    let width: number | undefined;
    let height: number | undefined;
    try {
      if (options.rasterizeImage) {
        const out = await options.rasterizeImage(sourcePath);
        writeFileSync(tmp, out.png, { flag: 'wx' });
        width = out.width;
        height = out.height;
      } else {
        copyFileSync(sourcePath, tmp);
      }
      renameSync(tmp, dest);
    } finally {
      rmSync(tmp, { force: true });
    }
    if (oldPath && oldPath !== dest) rmSync(oldPath, { force: true });
    return writeBrandSettings(dataDir, {
      ...current,
      intro: {
        enabled: true,
        file: fileName,
        name: basename(sourcePath).slice(0, 240),
        kind: 'image',
        durationSeconds: Math.min(10, Math.max(1, current.intro.durationSeconds || 3)),
        hasAudio: false,
        width,
        height,
      },
    });
  }

  const probe = await probeMediaFile(sourcePath, options.binariesDirectory ?? null);
  const fileName = `intro.${ext}`;
  const dest = join(dir, fileName);
  const tmp = join(dir, `.intro-${randomUUID()}.${ext}`);
  try {
    copyFileSync(sourcePath, tmp);
    renameSync(tmp, dest);
  } finally {
    rmSync(tmp, { force: true });
  }
  if (oldPath && oldPath !== dest) rmSync(oldPath, { force: true });
  return writeBrandSettings(dataDir, {
    ...current,
    intro: {
      enabled: true,
      file: fileName,
      name: basename(sourcePath).slice(0, 240),
      kind: 'video',
      durationSeconds: probe.durationSeconds,
      hasAudio: probe.hasAudio,
      width: probe.width,
      height: probe.height,
    },
  });
}

export function clearBrandIntro(dataDir: string): BrandSettings {
  const current = readBrandSettings(dataDir);
  const existing = safeBrandFile(dataDir, current.intro.file);
  if (existing) rmSync(existing, { force: true });
  return writeBrandSettings(dataDir, {
    ...current,
    intro: {
      enabled: false,
      file: null,
      name: '',
      kind: null,
      durationSeconds: 3,
      hasAudio: false,
      width: undefined,
      height: undefined,
    },
  });
}

/** Returns resolved absolute paths for active branding items to pass into the render worker. */
export function resolveRenderBrand(dataDir: string): RenderBrandConfig | undefined {
  const settings = readBrandSettings(dataDir);
  const result: RenderBrandConfig = {};
  if (settings.logo.enabled && settings.logo.file) {
    const logoPath = safeBrandFile(dataDir, settings.logo.file);
    if (logoPath) {
      result.logo = {
        path: logoPath,
        x: settings.logo.x,
        y: settings.logo.y,
        scale: settings.logo.scale,
        opacity: settings.logo.opacity,
      };
    }
  }
  if (settings.intro.enabled && settings.intro.file && settings.intro.kind) {
    const introPath = safeBrandFile(dataDir, settings.intro.file);
    if (introPath) {
      result.intro = {
        path: introPath,
        kind: settings.intro.kind,
        durationSeconds: settings.intro.durationSeconds,
        hasAudio: settings.intro.hasAudio,
      };
    }
  }
  return result.logo || result.intro ? result : undefined;
}

let brandServer: { dir: string; server: Promise<AssetServer> } | undefined;

async function brandAssetServer(dir: string): Promise<AssetServer> {
  mkdirSync(dir, { recursive: true });
  if (brandServer?.dir !== dir) {
    if (brandServer) void brandServer.server.then((s) => s.close()).catch(() => {});
    brandServer = { dir, server: startAssetServer(dir, true) };
  }
  return brandServer.server;
}

export async function getBrandState(dataDir: string): Promise<BrandState> {
  const settings = readBrandSettings(dataDir);
  const dir = brandDirOf(dataDir);
  const stamp = encodeURIComponent(settings.updatedAt);

  let logoPreviewUrl: string | null = null;
  const logoPath = safeBrandFile(dataDir, settings.logo.file);
  if (logoPath) {
    try {
      logoPreviewUrl = `data:image/png;base64,${readFileSync(logoPath).toString('base64')}`;
    } catch {
      logoPreviewUrl = null;
    }
  }

  let introPreviewUrl: string | null = null;
  const introPath = safeBrandFile(dataDir, settings.intro.file);
  if (introPath && settings.intro.file) {
    const server = await brandAssetServer(dir);
    introPreviewUrl = `${server.baseUrl}${encodeURIComponent(settings.intro.file)}?v=${stamp}`;
  }

  return { settings, logoPreviewUrl, introPreviewUrl };
}
