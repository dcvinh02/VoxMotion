import { describe, expect, it } from 'vitest';
import { moduleInfo } from './index';

describe('render module', () => {
  it('exposes its module info', () => {
    expect(moduleInfo.name).toBe('render');
  });
});
