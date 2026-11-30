import { SOCIAL_PLATFORMS, socialText } from '@core/project/social';
import { addBrandBookends } from '../core/brand';
import { tmpdir } from 'node:os';
import { audioPlan } from '@core/project/audio';
import { masterAudio } from './masterAudio';
import { finishSubtitledExport } from './finishSubtitledExport';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  statfsSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { makeCancelSignal, renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { AppError } from '@core/errors';
import { VIDEO_FORMATS } from '@core/project/formats';
import type { Project } from '@core/project/schema';
import { startAssetServer } from './assetServer';
import { COMPOSITION_ID } from './compositionProps';
import type { RenderProgress, RenderResult, RenderStage } from './types';

export type { RenderProgress, RenderResult, RenderStage } from './types';

export interface RenderJob {
  project: Project;
  viewport?: { width: number; height: number };
  exportPosts?: boolean;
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
  const { signal, onProgress } = job;
  const project = addBrandBookends(job.project);
  job = { ...job, project };
  if (project.script.scenes.some((scene) => scene.draft?.issues.length))
    throw new AppError('unsupportedFormat', 'Resolve unsupported script claims before export');
  const size = job.viewport ?? VIDEO_FORMATS[project.settings.format];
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
    const inputProps = {
      project,
      assetBaseUrl: server.baseUrl,
      brandBookends: true,
      viewport: job.viewport,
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
    await masterAudio(job, video, partial, work, cancelSignal);
    if (signal?.aborted) throw new AppError('cancelled', 'Render cancelled');
    const postFiles: { source: string; target: string }[] = [];
    if (job.exportPosts) {
      const prefix = job.output.slice(0, -4);
      const scenes = project.timeline.tracks
        .filter((track) => track.kind === 'scenes' && !track.muted)
        .flatMap((track) => track.clips)
        .filter((clip) => !clip.hidden);
      const featured = scenes.find((clip) => clip.assetRef) ?? scenes[0];
      const frame = Math.max(
        0,
        Math.min(
          total - 1,
          featured
            ? featured.start + Math.floor(featured.duration * 0.55)
            : Math.floor(total * 0.3),
        ),
      );
      for (const post of project.script.posts ?? []) {
        if (post.issues.length) continue;
        const platform = post.platform.toLowerCase();
        const file = join(work, platform + '.txt');
        writeFileSync(file, socialText(post));
        postFiles.push({ source: file, target: prefix + '-post-' + platform + '.txt' });
        if (post.cover) {
          const { width, height } = SOCIAL_PLATFORMS[post.platform];
          const coverProps = {
            ...inputProps,
            viewport: { width, height },
            brandBookends: false,
            coverTitle: post.title,
          };
          const coverCommon = { ...common, inputProps: coverProps };
          const coverComposition = await selectComposition({ ...coverCommon, id: COMPOSITION_ID });
          const destination = join(work, platform + '.png');
          await renderStill({
            ...coverCommon,
            composition: coverComposition,
            frame,
            output: destination,
            imageFormat: 'png',
            cancelSignal,
          });
          postFiles.push({ source: destination, target: prefix + '-post-' + platform + '.png' });
        }
      }
    }
    job.signal?.throwIfAborted();
    finishSubtitledExport(partial, job.output, project, postFiles);
    report('finishing', 1, total, total);
    return {
      output: job.output,
      width: size.width,
      height: size.height,
      fps: project.timeline.fps,
      durationInFrames: total,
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
