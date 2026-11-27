import { redact, redactString } from './redact';

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** Kinds of events (SPEC 9): user action, AI call, build, export, asset library, system. */
export const LOG_CATEGORIES = ['action', 'ai', 'render', 'export', 'library', 'system'] as const;
export type LogCategory = (typeof LOG_CATEGORIES)[number];

/** What callers write. */
export interface LogInput {
  level?: LogLevel;
  category: LogCategory;
  message: string;
  projectId?: string | null;
  /** Any JSON-friendly detail, e.g. { provider, model, tokens, result }. Never the key. */
  data?: unknown;
  durationMs?: number | null;
  /** Real cost in USD, for AI and voice calls. */
  costUsd?: number | null;
  /** Defaults to now. */
  time?: string;
}

/** A stored event. */
export interface LogEvent {
  id: number;
  time: string;
  level: LogLevel;
  category: LogCategory;
  projectId: string | null;
  message: string;
  data: unknown;
  durationMs: number | null;
  costUsd: number | null;
}

export type NewLogEvent = Omit<LogEvent, 'id'>;

const MAX_MESSAGE = 2000;
const MAX_DATA = 20_000;

export const isLogLevel = (v: unknown): v is LogLevel =>
  typeof v === 'string' && (LOG_LEVELS as readonly string[]).includes(v);
export const isLogCategory = (v: unknown): v is LogCategory =>
  typeof v === 'string' && (LOG_CATEGORIES as readonly string[]).includes(v);

const finiteOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Validates input (it may come from the renderer) and removes secrets. Everything that reaches
 * a sink has passed through here.
 */
export function normalizeLogInput(
  input: unknown,
  now: () => Date = () => new Date(),
): NewLogEvent | null {
  if (typeof input !== 'object' || input === null) return null;
  const raw = input as Record<string, unknown>;
  if (!isLogCategory(raw.category) || typeof raw.message !== 'string') return null;
  let data: unknown = raw.data === undefined ? null : redact(raw.data);
  // Second pass over the serialized form catches secrets split across keys and values.
  let json = data === null ? null : JSON.stringify(data);
  if (json !== null && json !== undefined) {
    json = redactString(json);
    data =
      json.length > MAX_DATA
        ? { truncated: true, preview: json.slice(0, MAX_DATA) }
        : JSON.parse(json);
  }
  const time =
    typeof raw.time === 'string' && !Number.isNaN(Date.parse(raw.time))
      ? new Date(raw.time).toISOString()
      : now().toISOString();
  return {
    time,
    level: isLogLevel(raw.level) ? raw.level : 'info',
    category: raw.category,
    projectId:
      typeof raw.projectId === 'string' && raw.projectId ? raw.projectId.slice(0, 200) : null,
    message: redactString(raw.message).slice(0, MAX_MESSAGE),
    data,
    durationMs: finiteOrNull(raw.durationMs),
    costUsd: finiteOrNull(raw.costUsd),
  };
}

/** Lower-case, accent-free text used for search ("Dựng" matches "dung"). */
export function searchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export interface LogQuery {
  levels?: LogLevel[];
  categories?: LogCategory[];
  /** A project id, or null for events that belong to no project. */
  projectId?: string | null;
  /** ISO times, inclusive. */
  from?: string;
  to?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface LogPage {
  events: LogEvent[];
  total: number;
}
