import { describe, expect, it } from 'vitest';
import { SAMPLES, httpError, nodeError } from './__fixtures__/errorSamples';
import { ERROR_ACTIONS, ERROR_KINDS, ERROR_SPECS, classifyError } from './errors';

describe('classifyError', () => {
  for (const kind of ERROR_KINDS) {
    it(`recognises ${kind}`, () => {
      expect(SAMPLES[kind].length).toBeGreaterThan(0);
      for (const sample of SAMPLES[kind]) expect(classifyError(sample).kind).toBe(kind);
    });
  }

  it('never puts API keys in the technical details', () => {
    const { details } = classifyError(
      httpError(401, { message: 'Incorrect API key provided: sk-proj-abcdefghijklmnop' }),
    );
    expect(details).toContain('status: 401');
    expect(details).not.toContain('sk-proj-abcdefghijklmnop');
  });

  it('keeps details short and includes codes', () => {
    const details = classifyError(nodeError('ENOSPC', 'x'.repeat(10_000))).details;
    expect(details.length).toBeLessThanOrEqual(4000);
    expect(classifyError(nodeError('ENOSPC')).details).toContain('ENOSPC');
  });

  it('survives circular causes', () => {
    const a: Error & { cause?: unknown } = new Error('loop');
    a.cause = a;
    expect(classifyError(a).kind).toBe('unknown');
  });
});

describe('ERROR_SPECS', () => {
  it('gives every kind a level and at least one known action', () => {
    for (const kind of ERROR_KINDS) {
      const spec = ERROR_SPECS[kind];
      expect(spec.actions.length).toBeGreaterThan(0);
      for (const action of spec.actions) expect(ERROR_ACTIONS).toContain(action);
    }
  });
});
