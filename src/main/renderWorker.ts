/**
 * Render worker: runs in its own Electron utility process so the interface never freezes.
 * Messages in:  { type: 'start', job } | { type: 'cancel' }
 * Messages out: { type: 'progress', progress } | { type: 'done', result } | { type: 'error', error }
 */
import { readFileSync } from 'node:fs';
import type { RenderBrandConfig } from '@core/brand';
import { classifyError } from '@core/errors';
import { migrateProject } from '@core/project/migrate';
import { renderProject, type RenderProgress, type RenderResult } from '@render/renderProject';

export interface WorkerJob {
  projectFile: string;
  projectDir: string;
  output: string;
  bundleDir: string;
  browserExecutable: string | null;
  binariesDirectory: string | null;
  brand?: RenderBrandConfig;
}

export type WorkerMessage =
  | { type: 'progress'; progress: RenderProgress }
  | { type: 'done'; result: RenderResult }
  | { type: 'error'; error: { kind: string; message: string } };

type Incoming = { type: 'start'; job: WorkerJob } | { type: 'cancel' };

const port = process.parentPort;
const controller = new AbortController();
const send = (message: WorkerMessage) => port.postMessage(message);

port.on('message', (event: { data: Incoming }) => {
  const message = event.data;
  if (message.type === 'cancel') {
    controller.abort();
    return;
  }
  if (message.type !== 'start') return;
  const { job } = message;
  void (async () => {
    try {
      const project = migrateProject(JSON.parse(readFileSync(job.projectFile, 'utf8')));
      let last = 0;
      const result = await renderProject({
        project,
        projectDir: job.projectDir,
        output: job.output,
        bundleDir: job.bundleDir,
        browserExecutable: job.browserExecutable,
        binariesDirectory: job.binariesDirectory,
        brand: job.brand,
        signal: controller.signal,
        onProgress: (progress) => {
          const now = Date.now();
          if (now - last < 100 && progress.progress < 1) return;
          last = now;
          send({ type: 'progress', progress });
        },
      });
      send({ type: 'done', result });
    } catch (error) {
      const { kind, details } = classifyError(error);
      send({ type: 'error', error: { kind, message: details } });
    } finally {
      // Give the last message a moment to leave, then end the process.
      setTimeout(() => process.exit(0), 50);
    }
  })();
});
