import { tmpdir } from 'node:os';
import { audioPlan } from '@core/project/audio';
import { masterAudio } from './masterAudio';
import { applyBranding } from './applyBranding';
import { finishSubtitledExport } from './finishSubtitledExport';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  statfsSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { makeCancelSignal, renderMedia, selectComposition } from '@remotion/renderer';
import type { RenderBrandConfig } from '@core/brand';
import { AppError } from '@core/errors';
import { VIDEO_FORMATS } from '@core/project/formats';
import type { Project } from '@core/project/schema';
import { startAssetServer } from './assetServer';
import { COMPOSITION_ID } from './compositionProps';
import type { RenderProgress, RenderResult, RenderStage } from './types';

export type { RenderProgress, RenderResult, RenderStage } from './types';

export interface RenderJob {
  project: Project;
  /** Folder the project's asset paths are relative to. */
  projectDir: string;
  /** Final .mp4 path. Written atomically: it only appears when complete. */
  output: string;
  /** Pre-built Remotion bundle (out/remotion-bundle). */
  bundleDir: string;
  browserExecutable?: string | null;
  /** Folder with Remotion's compositor/FFmpeg binaries (needed when packaged). */
  binariesDirectory?: string | null;
  concurrency?: number | null;
  brand?: RenderBrandConfig;
  signal?: AbortSignal;
  onProgress?: (progress: RenderProgress) => void;
}

/** Bytes needed: about 1.5 MB per second of 1080p video, plus room for temporary files. */
export function estimateRenderBytes(project: Project): number {
  const seconds = project.timeline.durationInFrames / project.timeline.fps;
  const decodedSeconds = audioPlan(project).clips.reduce((total, clip) => total + clip.length, 0);
  return (
    Math.ceil(seconds * 3 * 1024 * 1024 + seconds * 384000 + decodedSeconds * 192000) +
    300 * 1024 * 1024
  );
}

export function freeBytesAt(dir: string): number {
  let probe = dir;
  while (!existsSync(probe) && dirname(probe) !== probe) probe = dirname(probe);
  const fs = statfsSync(probe);
  return Number(fs.bavail) * Number(fs.bsize);
}

/** Throws AppError('diskFull') before anything is written if there is not enough space. */
export function checkDiskSpace(project: Project, dir: string, free = freeBytesAt(dir)): void {
  const need = estimateRenderBytes(project);
  if (free < need) {
    throw new AppError(
      'diskFull',
      `Need about ${Math.ceil(need / 1048576)} MB at ${dir}, ${Math.floor(free / 1048576)} MB free`,
    );
  }
}

/** Temporary file next to the output; it is renamed only after a successful render. */
export const partialPathFor = (output: string) =>
  join(dirname(output), `.${basename(output, '.mp4')}.rendering.mp4`);

/**
 * Renders a project to MP4 (H.264 + AAC) with Remotion. Cancelling (signal) or failing removes
 * the partial file. Uses only local files: the bundle, the browser and the project folder.
 */
export async function renderProject(job: RenderJob): Promise<RenderResult> {
  const { project, signal, onProgress } = job;
  if (project.script.scenes.some((scene) => scene.draft?.issues.length))
    throw new AppError('unsupportedFormat', 'Resolve unsupported script claims before export');
  const size = VIDEO_FORMATS[project.settings.format];
  const total = project.timeline.durationInFrames;
  const partial = partialPathFor(job.output);
  const report = (stage: RenderStage, progress: number, renderedFrames = 0, encodedFrames = 0) =>
    onProgress?.({ stage, progress, renderedFrames, encodedFrames, totalFrames: total });

  if (signal?.aborted) throw new AppError('cancelled', 'Render cancelled before start');
  mkdirSync(dirname(job.output), { recursive: true });
  checkDiskSpace(project, dirname(job.output));
  report('preparing', 0);

  const server = await startAssetServer(job.projectDir);
  const { cancelSignal, cancel } = makeCancelSignal();
  const onAbort = () => cancel();
  signal?.addEventListener('abort', onAbort);
  let work: string | undefined;
  try {
    work = mkdtempSync(join(tmpdir(), 'vox-audio-'));
    checkDiskSpace(project, work);
    const video = join(work, 'video.mp4');
    const brandLogo =
      job.brand?.logo && existsSync(job.brand.logo.path)
        ? {
            src: `data:image/png;base64,${readFileSync(job.brand.logo.path).toString('base64')}`,
            x: job.brand.logo.x,
            y: job.brand.logo.y,
            scale: job.brand.logo.scale,
            opacity: job.brand.logo.opacity,
          }
        : undefined;
    const inputProps = {
      project,
      assetBaseUrl: server.baseUrl,
      ...(brandLogo ? { brandLogo } : {}),
    };
    const chrome = process.env.VOXMOTION_RENDER_CHROME?.trim();
    const common = {
      serveUrl: job.bundleDir,
      inputProps,
      browserExecutable: chrome || job.browserExecutable || null,
      chromeMode: chrome ? ('chrome-for-testing' as const) : ('headless-shell' as const),
      binariesDirectory: job.binariesDirectory ?? null,
      logLevel: 'error' as const,
      chromiumOptions: {},
    };
    const composition = await selectComposition({ ...common, id: COMPOSITION_ID });
    if (signal?.aborted) throw new AppError('cancelled', 'Render cancelled');
    report('rendering', 0.02);
    await renderMedia({
      ...common,
      composition,
      codec: 'h264',
      audioCodec: 'aac',
      muted: true,
      outputLocation: video,
      overwrite: true,
      concurrency: job.concurrency ?? null,
      cancelSignal,
      onProgress: ({ progress, renderedFrames, encodedFrames, stitchStage }) =>
        report(
          stitchStage === 'muxing' ? 'finishing' : encodedFrames > 0 ? 'encoding' : 'rendering',
          0.02 + progress * 0.96,
          renderedFrames,
          encodedFrames,
        ),
      // Rendering stays fully offline: no license telemetry (Remotion free license, see LICENSES.md).
    });
    if (signal?.aborted) throw new AppError('cancelled', 'Render cancelled');
    const muxed = join(work, 'muxed.mp4');
    await masterAudio(job, video, muxed, work, cancelSignal);
    if (signal?.aborted) throw new AppError('cancelled', 'Render cancelled');
    const introOffsetSeconds = await applyBranding(muxed, partial, work, {
      brand: job.brand,
      width: size.width,
      height: size.height,
      fps: project.timeline.fps,
      binariesDirectory: job.binariesDirectory ?? null,
      signal,
      cancelSignal,
    });
    if (signal?.aborted) throw new AppError('cancelled', 'Render cancelled');
    finishSubtitledExport(partial, job.output, project, introOffsetSeconds);
    const finalFrames = total + Math.round(introOffsetSeconds * project.timeline.fps);
    report('finishing', 1, total, total);
    return {
      output: job.output,
      width: size.width,
      height: size.height,
      fps: project.timeline.fps,
      durationInFrames: finalFrames,
      bytes: statSync(job.output).size,
    };
  } catch (error) {
    rmSync(partial, { force: true });
    if (signal?.aborted || /cancel/i.test(String((error as Error)?.message))) {
      throw new AppError('cancelled', 'Render cancelled', { cause: error });
    }
    throw error;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    await server.close();
    if (work) rmSync(work, { recursive: true, force: true });
  }
}
