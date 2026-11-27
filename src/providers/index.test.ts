import { describe, expect, it } from 'vitest';
import { moduleInfo } from './index';

describe('providers module', () => {
  it('exposes its module info', () => {
    expect(moduleInfo.name).toBe('providers');
  });
});
