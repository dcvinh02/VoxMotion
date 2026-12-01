import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RenderInternals, type RenderMediaOptions } from '@remotion/renderer';
import { PNG } from 'pngjs';
import { MIX_RATE } from '@audio/mix';
import type { RenderBrandConfig } from '@core/brand';

export interface ApplyBrandingOptions {
  brand?: RenderBrandConfig;
  width: number;
  height: number;
  fps: number;
  binariesDirectory?: string | null;
  signal?: AbortSignal;
  cancelSignal?: RenderMediaOptions['cancelSignal'];
}

/**
 * Fits any PNG into an exact (targetW x targetH) canvas with centered letterboxing using pure Node,
 * so Remotion's minimal bundled FFmpeg never needs the optional `pad` filter.
 */
function fitPngToCanvas(srcPath: string, destPath: string, targetW: number, targetH: number) {
  const src = PNG.sync.read(readFileSync(srcPath));
  const out = new PNG({ width: targetW, height: targetH });
  // Fill opaque black background.
  for (let i = 0; i < targetW * targetH; i++) {
    out.data[i * 4] = 0;
    out.data[i * 4 + 1] = 0;
    out.data[i * 4 + 2] = 0;
    out.data[i * 4 + 3] = 255;
  }
  const scale = Math.min(targetW / Math.max(1, src.width), targetH / Math.max(1, src.height));
  const drawW = Math.max(1, Math.round(src.width * scale));
  const drawH = Math.max(1, Math.round(src.height * scale));
  const offsetX = Math.floor((targetW - drawW) / 2);
  const offsetY = Math.floor((targetH - drawH) / 2);

  for (let y = 0; y < drawH; y++) {
    const sy = Math.min(src.height - 1, Math.floor((y / drawH) * src.height));
    for (let x = 0; x < drawW; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x / drawW) * src.width));
      const si = (sy * src.width + sx) * 4;
      const di = ((offsetY + y) * targetW + (offsetX + x)) * 4;
      const a = (src.data[si + 3] ?? 255) / 255;
      out.data[di] = Math.round((src.data[si] ?? 0) * a);
      out.data[di + 1] = Math.round((src.data[si + 1] ?? 0) * a);
      out.data[di + 2] = Math.round((src.data[si + 2] ?? 0) * a);
      out.data[di + 3] = 255;
    }
  }
  writeFileSync(destPath, PNG.sync.write(out));
}

/**
 * Prepends an optional Brand Intro clip (image or video) onto the mastered MP4 using ONLY filters
 * compiled into Remotion's bundled FFmpeg (`scale`, `crop`, `format`, `anullsrc`, `aresample`,
 * `aformat`, `concat`). Brand Logo overlay is rendered directly inside VoxVideo for 1:1 fidelity.
 * Returns the intro duration in seconds (0 if no intro was prepended) so sidecar subtitles stay aligned.
 */
export async function applyBranding(
  input: string,
  output: string,
  work: string,
  options: ApplyBrandingOptions,
): Promise<number> {
  const { brand, width, height, fps, binariesDirectory = null, signal, cancelSignal } = options;
  const hasIntro = Boolean(brand?.intro && existsSync(brand.intro.path));

  if (!hasIntro || !brand?.intro) {
    renameSync(input, output);
    return 0;
  }

  const ffmpeg = (args: string[]) =>
    RenderInternals.callFf({
      bin: 'ffmpeg',
      args: ['-hide_banner', '-loglevel', 'error', '-y', ...args],
      indent: false,
      logLevel: 'error',
      binariesDirectory,
      cancelSignal,
    });

  signal?.throwIfAborted();
  const { path: introPath, kind, durationSeconds, hasAudio } = brand.intro;
  const introDur = Math.min(30, Math.max(0.5, durationSeconds));
  const introNorm = join(work, 'intro-norm.mp4');

  if (kind === 'image') {
    const fittedPng = join(work, 'intro-fitted.png');
    fitPngToCanvas(introPath, fittedPng, width, height);
    await ffmpeg([
      '-loop',
      '1',
      '-framerate',
      String(fps),
      '-t',
      String(introDur),
      '-i',
      fittedPng,
      '-f',
      'lavfi',
      '-t',
      String(introDur),
      '-i',
      `anullsrc=channel_layout=stereo:sample_rate=${MIX_RATE}`,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-r',
      String(fps),
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      String(MIX_RATE),
      '-ac',
      '2',
      '-shortest',
      introNorm,
    ]);
  } else if (hasAudio) {
    const vfCover = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},format=yuv420p`;
    await ffmpeg([
      '-i',
      introPath,
      '-t',
      String(introDur),
      '-vf',
      vfCover,
      '-af',
      `aresample=${MIX_RATE},aformat=channel_layouts=stereo`,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0',
      '-r',
      String(fps),
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      String(MIX_RATE),
      '-ac',
      '2',
      introNorm,
    ]);
  } else {
    const vfCover = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},format=yuv420p`;
    await ffmpeg([
      '-i',
      introPath,
      '-f',
      'lavfi',
      '-t',
      String(introDur),
      '-i',
      `anullsrc=channel_layout=stereo:sample_rate=${MIX_RATE}`,
      '-t',
      String(introDur),
      '-vf',
      vfCover,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-r',
      String(fps),
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      String(MIX_RATE),
      '-ac',
      '2',
      '-shortest',
      introNorm,
    ]);
  }

  signal?.throwIfAborted();
  await ffmpeg([
    '-i',
    introNorm,
    '-i',
    input,
    '-filter_complex',
    '[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[vout][aout]',
    '-map',
    '[vout]',
    '-map',
    '[aout]',
    '-r',
    String(fps),
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-crf',
    '18',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    String(MIX_RATE),
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    output,
  ]);
  return introDur;
}
