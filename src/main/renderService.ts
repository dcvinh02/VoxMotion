import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { utilityProcess, type UtilityProcess } from 'electron';
import { AppError, classifyError, isErrorKind, type ErrorKind } from '@core/errors';
import type { IpcResult } from '@core/dataLayout';
import type { AppSettings } from '@core/settings';
import type { VideoFormat } from '@core/project/formats';
import type { Logger } from '@logging/logger';
import {
  checkDiskSpace,
  partialPathFor,
  type RenderProgress,
  type RenderResult,
} from '@render/renderProject';
import { appendRunLog, exportFileFor, prepareDemoProject, recordExport } from './demoProject';
import { resolveRenderBrand } from './brandStore';
import type { RenderRuntime } from './renderRuntime';
import type { WorkerJob, WorkerMessage } from './renderWorker';

export interface DemoRenderResult extends RenderResult {
  projectDir: string;
  format: VideoFormat;
}

export interface RenderServiceOptions {
  dataDir: () => string;
  runtime: () => RenderRuntime;
  workerPath: string;
  mockMode?: boolean;
  log: Logger;
  onProgress: (progress: RenderProgress) => void;
}

/** How long a worker gets to stop by itself after Cancel before it is killed. */
const CANCEL_GRACE_MS = 5000;

/**
 * Runs one render at a time in a separate utility process. Whatever happens (done, failed,
 * cancelled, crashed), the partial video and the worker's temporary folder are removed.
 */
export class RenderService {
  private current: { worker: UtilityProcess; cancelled: boolean } | null = null;

  constructor(private readonly options: RenderServiceOptions) {}

  get busy(): boolean {
    return this.current !== null;
  }

  cancel(): void {
    const job = this.current;
    if (!job) return;
    job.cancelled = true;
    job.worker.postMessage({ type: 'cancel' });
    setTimeout(() => {
      if (this.current === job) job.worker.kill();
    }, CANCEL_GRACE_MS);
  }

  async renderDemo(
    format: VideoFormat,
    settings: AppSettings,
    existing?: ReturnType<typeof prepareDemoProject>,
  ): Promise<IpcResult<DemoRenderResult>> {
    if (this.current) return failure(new AppError('unknown', 'A render is already running'));
    const log = this.options.log.child({ category: 'render' });
    const started = Date.now();
    const runtime = this.options.runtime();
    let folder: ReturnType<typeof prepareDemoProject> | null = null;
    let output = '';
    const tmpDir = join(this.options.dataDir(), 'cache', 'render-tmp', randomUUID());
    try {
      if (runtime.missing.length) {
        throw new AppError(
          'fileNotFound',
          `Render runtime incomplete: ${runtime.missing.join(', ')}`,
        );
      }
      folder =
        existing ??
        prepareDemoProject(
          this.options.dataDir(),
          format,
          new Date(),
          settings,
          this.options.mockMode,
        );
      log.event({
        category: 'render',
        message: 'render started',
        projectId: folder.project.meta.id,
        data: { format },
      });
      appendRunLog(folder.dir, { event: 'render started', format });
      output = exportFileFor(folder.dir, format);
      mkdirSync(dirname(output), { recursive: true });
      checkDiskSpace(folder.project, dirname(output));
      mkdirSync(tmpDir, { recursive: true });

      const job: WorkerJob = {
        projectFile: folder.projectFile,
        projectDir: folder.dir,
        output,
        bundleDir: runtime.bundleDir,
        browserExecutable: runtime.browserExecutable,
        binariesDirectory: runtime.binariesDirectory,
        brand: resolveRenderBrand(this.options.dataDir()),
      };
      const result = await this.runWorker(job, tmpDir);
      recordExport(folder, format);
      const durationMs = Date.now() - started;
      appendRunLog(folder.dir, {
        event: 'render finished',
        format,
        durationMs,
        bytes: result.bytes,
      });
      log.event({
        category: 'export',
        message: 'video exported',
        projectId: folder.project.meta.id,
        durationMs,
        data: { format, width: result.width, height: result.height, bytes: result.bytes },
      });
      return { ok: true, value: { ...result, projectDir: folder.dir, format } };
    } catch (error) {
      const { kind } = classifyError(error);
      const durationMs = Date.now() - started;
      if (folder)
        appendRunLog(folder.dir, {
          event: kind === 'cancelled' ? 'render cancelled' : 'render failed',
          format,
          durationMs,
          kind,
          details: classifyError(error).details.slice(0, 2000),
        });
      log.event({
        level: kind === 'cancelled' ? 'info' : 'error',
        category: 'render',
        message: kind === 'cancelled' ? 'render cancelled' : 'render failed',
        projectId: folder?.project.meta.id ?? null,
        durationMs,
        data: { format, error: classifyError(error) },
      });
      if (output) rmSync(partialPathFor(output), { force: true });
      return failure(error);
    } finally {
      await removeWithRetry(tmpDir);
    }
  }

  private runWorker(job: WorkerJob, tmpDir: string): Promise<RenderResult> {
    return new Promise((resolve, reject) => {
      // Temporary files of the browser and FFmpeg go to tmpDir, which is always deleted afterwards.
      const worker = utilityProcess.fork(this.options.workerPath, [], {
        serviceName: 'VoxMotion render',
        env: { ...process.env, TMPDIR: tmpDir, TEMP: tmpDir, TMP: tmpDir },
        stdio: 'pipe',
      });
      const state = { worker, cancelled: false };
      this.current = state;
      let settled = false;
      let exited = false;
      // Settle only once the worker process has really ended, so its files can be removed.
      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        const done = () => {
          this.current = null;
          fn();
        };
        if (exited) {
          done();
          return;
        }
        const timer = setTimeout(() => {
          worker.kill();
          done();
        }, 3000);
        worker.once('exit', () => {
          clearTimeout(timer);
          done();
        });
      };
      worker.stderr?.on('data', (chunk: Buffer) =>
        this.options.log.debug('render worker', String(chunk).slice(0, 2000)),
      );
      worker.on('message', (message: WorkerMessage) => {
        if (message.type === 'progress') this.options.onProgress(message.progress);
        else if (message.type === 'done') finish(() => resolve(message.result));
        else if (message.type === 'error')
          finish(() => reject(new AppError(asKind(message.error.kind), message.error.message)));
      });
      worker.on('exit', (code) => {
        exited = true;
        finish(() =>
          reject(
            state.cancelled
              ? new AppError('cancelled', 'Render cancelled')
              : new AppError('unknown', `Render worker stopped unexpectedly (exit code ${code})`),
          ),
        );
      });
      worker.on('spawn', () => worker.postMessage({ type: 'start', job }));
    });
  }
}

/** Deletes a folder, retrying briefly while the OS releases files of a process that just ended. */
async function removeWithRetry(dir: string): Promise<void> {
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
}

function asKind(kind: string): ErrorKind {
  return isErrorKind(kind) ? kind : 'unknown';
}

function failure(error: unknown): IpcResult<never> {
  const { kind, details } = classifyError(error);
  return { ok: false, error: { kind, message: details } };
}
