import {
  normalizeLogInput,
  type LogCategory,
  type LogInput,
  type LogLevel,
  type NewLogEvent,
} from './events';

export type LogSink = (event: NewLogEvent) => void;

export interface Logger {
  /** Writes a full event. */
  event(input: LogInput): void;
  debug(message: string, data?: unknown): void;
  info(message: string, data?: unknown): void;
  warn(message: string, data?: unknown): void;
  error(message: string, data?: unknown): void;
  /** A logger with a different default category or project. */
  child(defaults: { category?: LogCategory; projectId?: string | null }): Logger;
}

export interface LoggerOptions {
  sinks: LogSink[];
  category?: LogCategory;
  projectId?: string | null;
  minLevel?: LogLevel;
  now?: () => Date;
}

const ORDER: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

/** Creates a logger. Every event is validated and redacted before it reaches any sink. */
export function createLogger({
  sinks,
  category = 'system',
  projectId = null,
  minLevel = 'info',
  now = () => new Date(),
}: LoggerOptions): Logger {
  const write = (input: LogInput) => {
    const event = normalizeLogInput({ projectId, ...input }, now);
    if (!event || ORDER[event.level] < ORDER[minLevel]) return;
    for (const sink of sinks) {
      try {
        sink(event);
      } catch {
        // A broken sink must never break the app.
      }
    }
  };
  const simple = (level: LogLevel) => (message: string, data?: unknown) =>
    write({ level, category, message, data });
  return {
    event: write,
    debug: simple('debug'),
    info: simple('info'),
    warn: simple('warn'),
    error: simple('error'),
    child: (defaults) =>
      createLogger({
        sinks,
        minLevel,
        now,
        category: defaults.category ?? category,
        projectId: defaults.projectId === undefined ? projectId : defaults.projectId,
      }),
  };
}

export const consoleSink: LogSink = (event) => {
  const line = `[${event.time}] ${event.level.toUpperCase()} ${event.category}: ${event.message}`;
  const method = event.level === 'debug' ? 'log' : event.level;
  if (event.data === null) console[method](line);
  else console[method](line, event.data);
};
