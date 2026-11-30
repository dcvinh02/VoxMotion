import type { Project } from '@core/project/schema';
import { randomUUID } from 'node:crypto';
import { availableParallelism, totalmem } from 'node:os';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { ExportPreset, QueueRow } from '@core/project/exportQueue';

type Entry = {
  row: QueueRow;
  file: string;
  preset: ExportPreset;
  snapshot?: Project;
  overwrite: boolean;
  controller?: AbortController;
  restore?: 'paused' | 'queued';
};
type Execute = (
  entry: Entry,
  signal: AbortSignal,
  progress: (value: number) => void,
) => Promise<void>;

export function exportArtifacts(output: string, format: ExportPreset['format'], sidecar: boolean) {
  if (!sidecar) return [output];
  const stem = format === 'png' ? output : output.slice(0, -extname(output).length);
  return [output, stem + '.srt', stem + '.vtt'];
}
export function queueDestination(
  directory: string,
  stem: string,
  extension: ExportPreset['format'],
  overwrite: boolean,
  reserved: ReadonlySet<string>,
  sidecar = false,
) {
  for (let version = 1; version <= 10000; version++) {
    const path = join(
      directory,
      stem + (version === 1 ? '' : `-${version}`) + (extension === 'png' ? '' : '.' + extension),
    );
    if (
      exportArtifacts(path, extension, sidecar).every(
        (file) => !reserved.has(file) && (overwrite || !existsSync(file)),
      )
    )
      return path;
  }
  throw new Error('No available export destination');
}

export class ExportQueue {
  private entries: Entry[] = [];
  concurrency = Math.max(
    1,
    Math.min(4, Math.floor(availableParallelism() / 2), Math.floor(totalmem() / 4e9)),
  );
  constructor(private readonly execute: Execute) {}
  state() {
    return { rows: this.entries.map((entry) => ({ ...entry.row })), concurrency: this.concurrency };
  }
  hasWork(file?: string) {
    return this.entries.some(
      (e) => (!file || e.file === file) && ['queued', 'running', 'paused'].includes(e.row.status),
    );
  }
  reserved() {
    return new Set(
      this.entries
        .filter((e) => ['queued', 'paused', 'running'].includes(e.row.status))
        .flatMap((e) =>
          exportArtifacts(e.row.output, e.preset.format, e.preset.subtitles === 'sidecar'),
        ),
    );
  }
  add(
    file: string,
    project: string,
    preset: ExportPreset,
    output: string,
    overwrite = false,
    snapshot?: Project,
  ) {
    this.entries.push({
      file,
      preset,
      snapshot,
      overwrite,
      row: {
        id: randomUUID(),
        project,
        preset: preset.name,
        output,
        status: 'queued',
        priority: 0,
        progress: 0,
      },
    });
  }
  control(action: 'pause' | 'cancel' | 'retry' | 'prioritize', id: string) {
    const entry = this.entries.find((e) => e.row.id === id);
    if (!entry) return;
    const { row } = entry;
    if (action === 'prioritize' && ['queued', 'paused'].includes(row.status)) row.priority++;
    if (action === 'retry' && ['failed', 'cancelled', 'paused'].includes(row.status)) {
      row.status = 'queued';
      row.error = undefined;
      row.progress = 0;
    }
    if (action === 'pause' && row.status === 'queued') row.status = 'paused';
    if (action === 'pause' && row.status === 'running') {
      entry.restore = 'paused';
      entry.controller?.abort();
    }
    if (action === 'cancel' && row.status === 'running') {
      entry.restore = undefined;
      entry.controller?.abort();
    }
    if (action === 'cancel' && ['queued', 'paused'].includes(row.status)) row.status = 'cancelled';
    this.pump();
  }
  pump() {
    const slots = this.concurrency - this.entries.filter((e) => e.row.status === 'running').length;
    if (slots <= 0) return;
    const ready = this.entries
      .filter((e) => e.row.status === 'queued')
      .sort((a, b) => b.row.priority - a.row.priority)
      .slice(0, slots);
    for (const entry of ready) {
      const controller = new AbortController();
      entry.controller = controller;
      entry.row.status = 'running';
      void Promise.resolve()
        .then(() =>
          this.execute(entry, controller.signal, (progress) => {
            entry.row.progress = progress;
          }),
        )
        .then(
          () => {
            entry.row.status = 'done';
            entry.row.progress = 1;
            entry.snapshot = undefined;
          },
          (error) => {
            entry.row.status = controller.signal.aborted
              ? (entry.restore ?? 'cancelled')
              : 'failed';
            if (!controller.signal.aborted)
              entry.row.error = error instanceof Error ? error.message : String(error);
          },
        )
        .finally(() => {
          entry.controller = undefined;
          entry.restore = undefined;
          this.pump();
        });
    }
  }
}
