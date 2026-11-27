import { describe, expect, it } from 'vitest';
import { moduleInfo } from './index';

describe('library module', () => {
  it('exposes its module info', () => {
    expect(moduleInfo.name).toBe('library');
  });
});
