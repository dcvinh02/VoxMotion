import { AppError, type ErrorKind } from '../errors';

export const nodeError = (code: string, message = code) =>
  Object.assign(new Error(message), { code });
export const httpError = (
  status: number,
  body?: { type?: string; code?: string; message?: string },
) => Object.assign(new Error(body?.message ?? `HTTP ${status}`), { status, error: body });

/** Test fixture: realistic raw errors for every kind, as they come from Node, fetch, FFmpeg or AI providers. */
export const SAMPLES: Record<ErrorKind, unknown[]> = {
  offline: [
    nodeError('ENOTFOUND', 'getaddrinfo ENOTFOUND api.example.com'),
    new TypeError('Failed to fetch'),
    Object.assign(new TypeError('fetch failed'), { cause: nodeError('EAI_AGAIN') }),
  ],
  timeout: [
    nodeError('ETIMEDOUT'),
    Object.assign(new Error('The operation timed out'), { name: 'TimeoutError' }),
    httpError(504),
  ],
  rateLimited: [
    httpError(429, { type: 'rate_limit_error', message: 'Rate limit reached' }),
    new Error('Too Many Requests'),
  ],
  quotaExceeded: [
    httpError(429, { code: 'insufficient_quota', message: 'You exceeded your current quota' }),
    httpError(400, { message: 'Your credit balance is too low' }),
    httpError(402),
  ],
  budgetReached: [new AppError('budgetReached', 'Monthly budget reached')],
  invalidKey: [
    httpError(401, { type: 'authentication_error', message: 'invalid x-api-key' }),
    httpError(400, { message: 'API key not valid. Please pass a valid API key.' }),
    httpError(401, {
      code: 'invalid_api_key',
      message: 'Incorrect API key provided: sk-abc12345678',
    }),
  ],
  missingKey: [new AppError('missingKey', 'No key for provider')],
  modelNotFound: [
    httpError(404, { type: 'not_found_error', message: 'model: claude-x' }),
    httpError(404, { code: 'model_not_found', message: 'The model gpt-x does not exist' }),
    new Error('model "llama9" not found, try pulling it first'),
  ],
  providerUnavailable: [
    httpError(529, { type: 'overloaded_error', message: 'Overloaded' }),
    httpError(503),
    nodeError('ECONNREFUSED', 'connect ECONNREFUSED 127.0.0.1:11434'),
  ],
  diskFull: [nodeError('ENOSPC', 'ENOSPC: no space left on device, write')],
  permissionDenied: [
    nodeError('EACCES', "EACCES: permission denied, open '/x'"),
    nodeError('EPERM'),
  ],
  fileNotFound: [nodeError('ENOENT', "ENOENT: no such file or directory, open 'a.png'")],
  fileCorrupt: [
    new Error('Invalid data found when processing input'),
    new Error('moov atom not found'),
    new Error('Unexpected end of file'),
  ],
  unsupportedFormat: [
    new Error('Unsupported image format: .heic'),
    new AppError('unsupportedFormat', 'x'),
  ],
  locationNotUsable: [new AppError('locationNotUsable', 'Target folder is not empty')],
  cancelled: [Object.assign(new Error('The operation was aborted'), { name: 'AbortError' })],
  unknown: [new Error('Something strange'), 'plain string', 42, null, undefined, { weird: true }],
};
