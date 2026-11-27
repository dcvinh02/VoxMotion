import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LogEvent, LogPage, LogQuery, NewLogEvent } from './events';
import { createLogger, type LogSink, type Logger } from './logger';
import { RotatingFile, type RotatingFileOptions } from './rotatingFile';
import { LogStore } from './store';

export const LOG_DB_FILE = 'voxmotion-log.db';
export const LOG_TEXT_FILE = 'voxmotion.log';

export type ExportFormat = 'jsonl' | 'txt';

export interface LogServiceOptions {
  /** Extra sinks such as the console. */
  extraSinks?: LogSink[];
  rotation?: RotatingFileOptions;
  /** Told about every new event (e.g. to refresh an open log tab). */
  onEvent?: (event: NewLogEvent) => void;
}

/**
 * Owns the log database and the rotating text file inside <data>/logs. While the data folder is
 * being moved the service is detached: events are kept in memory and written once reattached.
 */
export class LogService {
  private store: LogStore | null = null;
  private file: RotatingFile | null = null;
  private pending: NewLogEvent[] = [];
  readonly logger: Logger;

  constructor(
    logsDir: string,
    private readonly options: LogServiceOptions = {},
  ) {
    this.attach(logsDir);
    const sink: LogSink = (event) => this.write(event);
    this.logger = createLogger({ sinks: [sink, ...(options.extraSinks ?? [])], minLevel: 'debug' });
  }

  attach(logsDir: string): void {
    this.file = new RotatingFile(join(logsDir, LOG_TEXT_FILE), this.options.rotation);
    this.store = new LogStore(join(logsDir, LOG_DB_FILE));
    const queued = this.pending;
    this.pending = [];
    for (const event of queued) this.persist(event);
  }

  detach(): void {
    this.store?.close();
    this.store = null;
    this.file = null;
  }

  query(query: LogQuery): LogPage {
    return this.store?.query(query) ?? { events: [], total: 0 };
  }

  projects(): string[] {
    return this.store?.projects() ?? [];
  }

  clear(before?: string): number {
    const deleted = this.store?.clear(before) ?? 0;
    if (!before) this.file?.clearRotated();
    return deleted;
  }

  /** Writes the matching events to `target`. Returns how many were written. */
  export(target: string, query: LogQuery, format: ExportFormat): number {
    const lines: string[] = [];
    for (const event of this.store?.iterate(query) ?? []) lines.push(formatLine(event, format));
    writeFileSync(target, lines.length ? `${lines.join('\n')}\n` : '', 'utf8');
    return lines.length;
  }

  close(): void {
    this.detach();
  }

  private write(event: NewLogEvent): void {
    if (!this.store) this.pending.push(event);
    else this.persist(event);
    this.options.onEvent?.(event);
  }

  private persist(event: NewLogEvent): void {
    this.store?.insert(event);
    try {
      this.file?.write(event);
    } catch {
      // The database copy is enough if the text file cannot be written.
    }
  }
}

export function formatLine(event: LogEvent, format: ExportFormat): string {
  if (format === 'jsonl') return JSON.stringify(event);
  const extras = [
    event.projectId ? `project=${event.projectId}` : '',
    event.durationMs !== null ? `duration=${Math.round(event.durationMs)}ms` : '',
    event.costUsd !== null ? `cost=$${event.costUsd}` : '',
    event.data !== null ? `data=${JSON.stringify(event.data)}` : '',
  ].filter(Boolean);
  return `${event.time} ${event.level.toUpperCase().padEnd(5)} ${event.category.padEnd(7)} ${event.message}${
    extras.length ? ` | ${extras.join(' ')}` : ''
  }`;
}
