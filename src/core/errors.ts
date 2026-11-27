import { redactString } from '@logging/redact';

/**
 * Every problem the user can see belongs to one of these kinds. Each kind has a full
 * message (title, why, impact, actions) in vi and en — see src/ui/feedback/friendlyError.ts.
 */
export const ERROR_KINDS = [
  'offline',
  'timeout',
  'rateLimited',
  'quotaExceeded',
  'budgetReached',
  'invalidKey',
  'missingKey',
  'modelNotFound',
  'providerUnavailable',
  'diskFull',
  'permissionDenied',
  'fileNotFound',
  'fileCorrupt',
  'unsupportedFormat',
  'locationNotUsable',
  'cancelled',
  'unknown',
] as const;
export type ErrorKind = (typeof ERROR_KINDS)[number];

export const isErrorKind = (value: unknown): value is ErrorKind =>
  typeof value === 'string' && (ERROR_KINDS as readonly string[]).includes(value);

export const NOTICE_LEVELS = ['info', 'success', 'warning', 'error'] as const;
export type NoticeLevel = (typeof NOTICE_LEVELS)[number];

/** Things the user can do about a problem. Labels live in the translation files. */
export const ERROR_ACTIONS = [
  'retry',
  'dismiss',
  'openSettings',
  'chooseModel',
  'openDataFolder',
  'chooseLocation',
  'chooseFile',
] as const;
export type ErrorActionId = (typeof ERROR_ACTIONS)[number];

export type NonEmpty<T> = readonly [T, ...T[]];

export interface ErrorSpec {
  level: NoticeLevel;
  /** First action is the recommended one. */
  actions: NonEmpty<ErrorActionId>;
}

export const ERROR_SPECS: Record<ErrorKind, ErrorSpec> = {
  offline: { level: 'error', actions: ['retry', 'dismiss'] },
  timeout: { level: 'warning', actions: ['retry', 'dismiss'] },
  rateLimited: { level: 'warning', actions: ['retry', 'dismiss'] },
  quotaExceeded: { level: 'error', actions: ['openSettings', 'dismiss'] },
  budgetReached: { level: 'warning', actions: ['openSettings', 'dismiss'] },
  invalidKey: { level: 'error', actions: ['openSettings', 'dismiss'] },
  missingKey: { level: 'warning', actions: ['openSettings', 'dismiss'] },
  modelNotFound: { level: 'error', actions: ['chooseModel', 'dismiss'] },
  providerUnavailable: { level: 'warning', actions: ['retry', 'openSettings'] },
  diskFull: { level: 'error', actions: ['openDataFolder', 'retry'] },
  permissionDenied: { level: 'error', actions: ['chooseLocation', 'retry'] },
  fileNotFound: { level: 'error', actions: ['chooseFile', 'dismiss'] },
  fileCorrupt: { level: 'error', actions: ['chooseFile', 'dismiss'] },
  unsupportedFormat: { level: 'warning', actions: ['chooseFile', 'dismiss'] },
  locationNotUsable: { level: 'warning', actions: ['chooseLocation', 'dismiss'] },
  cancelled: { level: 'info', actions: ['retry', 'dismiss'] },
  unknown: { level: 'error', actions: ['retry', 'dismiss'] },
};

/** An error raised by VoxMotion's own code that already knows its kind. */
export class AppError extends Error {
  readonly kind: ErrorKind;
  constructor(kind: ErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AppError';
    this.kind = kind;
  }
}

export interface ClassifiedError {
  kind: ErrorKind;
  /** Technical details for the collapsed section. Secrets are already removed. */
  details: string;
}

interface Facts {
  name: string;
  message: string;
  codes: string[];
  status: number | undefined;
}

const MAX_DETAILS = 4000;

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : undefined;
}

function collectFacts(error: unknown): Facts {
  const facts: Facts = { name: '', message: '', codes: [], status: undefined };
  const seen = new Set<unknown>();
  let current: unknown = error;
  // Walk the error, its `cause` chain and common provider response shapes.
  for (let depth = 0; current !== undefined && current !== null && depth < 5; depth++) {
    if (seen.has(current)) break;
    seen.add(current);
    if (typeof current === 'string') {
      facts.message += ` ${current}`;
      break;
    }
    const rec = asRecord(current);
    if (!rec) break;
    if (!facts.name && typeof rec.name === 'string') facts.name = rec.name;
    if (typeof rec.message === 'string') facts.message += ` ${rec.message}`;
    for (const key of ['code', 'type', 'errno', 'reason']) {
      const v = rec[key];
      if (typeof v === 'string') facts.codes.push(v);
    }
    const status = rec.status ?? rec.statusCode ?? asRecord(rec.response)?.status;
    if (facts.status === undefined && typeof status === 'number') facts.status = status;
    const body = asRecord(rec.error);
    if (body) {
      for (const key of ['type', 'code'])
        if (typeof body[key] === 'string') facts.codes.push(body[key] as string);
      if (typeof body.message === 'string') facts.message += ` ${body.message}`;
    }
    current = rec.cause;
  }
  facts.message = facts.message.trim();
  return facts;
}

function detailsOf(error: unknown, facts: Facts): string {
  const lines: string[] = [];
  lines.push(facts.name ? `${facts.name}: ${facts.message}` : facts.message || String(error));
  if (facts.codes.length) lines.push(`code: ${[...new Set(facts.codes)].join(', ')}`);
  if (facts.status !== undefined) lines.push(`status: ${facts.status}`);
  const stack = asRecord(error)?.stack;
  if (typeof stack === 'string') lines.push(stack.split('\n').slice(1, 6).join('\n'));
  return redactString(lines.filter(Boolean).join('\n')).slice(0, MAX_DETAILS);
}

const has = (facts: Facts, ...codes: string[]) =>
  facts.codes.some((c) => codes.includes(c) || codes.includes(c.toUpperCase()));

function kindOf(error: unknown, f: Facts): ErrorKind {
  if (error instanceof AppError) return error.kind;
  const msg = f.message;
  const s = f.status;

  if (f.name === 'AbortError' || has(f, 'ABORT_ERR')) return 'cancelled';
  if (
    f.name === 'TimeoutError' ||
    has(f, 'ETIMEDOUT', 'ESOCKETTIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT') ||
    s === 408 ||
    s === 504 ||
    /timed? ?out/i.test(msg)
  )
    return 'timeout';
  if (
    has(f, 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'ENETDOWN', 'ERR_INTERNET_DISCONNECTED') ||
    /failed to fetch|network ?error|getaddrinfo|internet disconnected|fetch failed/i.test(msg)
  )
    return 'offline';
  if (has(f, 'ENOSPC', 'EDQUOT') || /no space left|disk (is )?full/i.test(msg)) return 'diskFull';
  if (has(f, 'EACCES', 'EPERM', 'EROFS') || /permission denied|operation not permitted/i.test(msg))
    return 'permissionDenied';
  if (has(f, 'ENOENT') || /no such file or directory/i.test(msg)) return 'fileNotFound';
  if (
    has(f, 'insufficient_quota', 'billing_error', 'payment_required') ||
    s === 402 ||
    /quota|credit balance|billing|insufficient (funds|credits?)/i.test(msg)
  )
    return 'quotaExceeded';
  if (
    has(f, 'authentication_error', 'invalid_api_key', 'unauthorized', 'permission_error') ||
    s === 401 ||
    s === 403 ||
    /invalid (x-)?api[- ]?key|incorrect api key|api key not valid|unauthori[sz]ed/i.test(msg)
  )
    return 'invalidKey';
  if (
    has(f, 'rate_limit_error', 'rate_limit_exceeded') ||
    s === 429 ||
    /rate limit|too many requests/i.test(msg)
  )
    return 'rateLimited';
  if (
    has(f, 'model_not_found') ||
    (/model/i.test(msg) &&
      (s === 404 || /does not exist|not found|unknown model|no such model/i.test(msg)))
  )
    return 'modelNotFound';
  if (
    has(
      f,
      'overloaded_error',
      'api_error',
      'server_error',
      'ECONNREFUSED',
      'ECONNRESET',
      'service_unavailable',
    ) ||
    (s !== undefined && s >= 500)
  )
    return 'providerUnavailable';
  if (
    /invalid data found|moov atom not found|unexpected end of (file|data|input)|corrupt|malformed|bad header|truncated|invalid (png|jpe?g|wav|mp3|svg|zip)/i.test(
      msg,
    )
  )
    return 'fileCorrupt';
  if (/unsupported|not supported|unknown (file )?format|invalid file type/i.test(msg))
    return 'unsupportedFormat';
  return 'unknown';
}

/** Turns any thrown value into a known kind plus safe technical details. */
export function classifyError(error: unknown): ClassifiedError {
  const facts = collectFacts(error);
  return { kind: kindOf(error, facts), details: detailsOf(error, facts) };
}
