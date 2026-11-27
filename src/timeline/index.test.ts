import { describe, expect, it } from 'vitest';
import { moduleInfo } from './index';

describe('timeline module', () => {
  it('exposes its module info', () => {
    expect(moduleInfo.name).toBe('timeline');
  });
});
