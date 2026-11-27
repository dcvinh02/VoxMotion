import { describe, expect, it } from 'vitest';
import { LOG_CATEGORIES, normalizeLogInput, searchText, type NewLogEvent } from './events';
import { createLogger } from './logger';
import { FAKE_KEYS } from './__fixtures__/fakeKeys';
import { REDACTED, forgetSecret, redact, redactString, registerSecret } from './redact';

const fixedNow = () => new Date('2026-01-01T00:00:00.000Z');

describe('createLogger', () => {
  it('writes structured events at or above the minimum level', () => {
    const events: NewLogEvent[] = [];
    const log = createLogger({ sinks: [(e) => events.push(e)], now: fixedNow });
    log.debug('hidden');
    log.info('shown', { n: 1 });
    log.event({
      level: 'warn',
      category: 'ai',
      message: 'script written',
      projectId: 'p1',
      data: { provider: 'mock', model: 'm' },
      durationMs: 1234,
      costUsd: 0.012,
    });
    expect(events.map((e) => e.level)).toEqual(['info', 'warn']);
    expect(events[0]).toEqual({
      time: '2026-01-01T00:00:00.000Z',
      level: 'info',
      category: 'system',
      projectId: null,
      message: 'shown',
      data: { n: 1 },
      durationMs: null,
      costUsd: null,
    });
    expect(events[1]).toMatchObject({
      category: 'ai',
      projectId: 'p1',
      durationMs: 1234,
      costUsd: 0.012,
    });
  });

  it('children carry a default category and project', () => {
    const events: NewLogEvent[] = [];
    createLogger({ sinks: [(e) => events.push(e)] })
      .child({ category: 'render', projectId: 'demo' })
      .info('frame');
    expect(events[0]).toMatchObject({ category: 'render', projectId: 'demo' });
  });

  it('a broken sink never breaks logging', () => {
    const events: NewLogEvent[] = [];
    const log = createLogger({
      sinks: [
        () => {
          throw new Error('disk gone');
        },
        (e) => events.push(e),
      ],
    });
    expect(() => log.info('still works')).not.toThrow();
    expect(events).toHaveLength(1);
  });

  it('rejects invalid input from the renderer', () => {
    expect(normalizeLogInput({ category: 'nope', message: 'x' })).toBeNull();
    expect(normalizeLogInput({ category: 'action' })).toBeNull();
    expect(normalizeLogInput('x')).toBeNull();
    expect(normalizeLogInput({ category: 'action', message: 'x', level: 'loud' })?.level).toBe(
      'info',
    );
    for (const category of LOG_CATEGORIES)
      expect(normalizeLogInput({ category, message: 'x' })).not.toBeNull();
  });
});

describe('redaction', () => {
  it.each(FAKE_KEYS)('hides %s wherever it appears', (key) => {
    const text = redactString(`calling with ${key} now`);
    expect(text).not.toContain(key);
    expect(text).toContain(REDACTED);
    const nested = JSON.stringify(
      redact({ a: [{ note: `key ${key}` }], headers: `Bearer ${key}` }),
    );
    expect(nested).not.toContain(key);
  });

  it('hides values of secret-looking fields and key=value pairs', () => {
    const out = JSON.stringify(
      redact({
        apiKey: 'plain-secret',
        password: 'hunter22',
        url: 'https://x.test/v1?key=abcdef123456&q=1',
      }),
    );
    expect(out).not.toContain('plain-secret');
    expect(out).not.toContain('hunter22');
    expect(out).not.toContain('abcdef123456');
    expect(out).toContain('q=1');
  });

  it('hides registered secrets of any shape', () => {
    registerSecret('custom-local-token-0001');
    expect(redactString('token is custom-local-token-0001!')).toBe(`token is ${REDACTED}!`);
    forgetSecret('custom-local-token-0001');
  });

  it('handles cycles and errors and keeps normal values', () => {
    const a: Record<string, unknown> = { name: 'a' };
    a.self = a;
    expect(redact(a)).toEqual({ name: 'a', self: '[circular]' });
    expect(redact(new Error('token sk-1234567890abc'))).toEqual({
      name: 'Error',
      message: `token ${REDACTED}`,
    });
    expect(redact({ count: 3, title: 'Hello', ok: true, none: null })).toEqual({
      count: 3,
      title: 'Hello',
      ok: true,
      none: null,
    });
  });
});

describe('searchText', () => {
  it('ignores case and Vietnamese accents', () => {
    expect(searchText('Dựng VIDEO Đẹp')).toBe('dung video dep');
  });
});
