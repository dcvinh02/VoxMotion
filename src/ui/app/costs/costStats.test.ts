import { describe, expect, it } from 'vitest';
import { budgetStatus, byProvider, dailyTotals, type CostEntry } from './costStats';

const NOW = new Date('2026-04-15T12:00:00Z');
const ENTRIES: CostEntry[] = [
  { date: '2026-03-30T10:00:00Z', provider: 'p1', model: 'm1', usd: 9 },
  { date: '2026-04-02T10:00:00Z', provider: 'p1', model: 'm1', usd: 1.5 },
  { date: '2026-04-02T15:00:00Z', provider: 'p2', model: 'm2', usd: 0.5 },
  { date: '2026-04-15T08:00:00Z', provider: 'p1', model: 'm1', usd: 2.0 },
];

describe('costStats', () => {
  it('computes budget status thresholds accurately', () => {
    expect(budgetStatus(0, 0)).toBe('unset');
    expect(budgetStatus(2, 10)).toBe('ok');
    expect(budgetStatus(8, 10)).toBe('near');
    expect(budgetStatus(10, 10)).toBe('blocked');
  });

  it('aggregates daily totals and provider shares within the active month only', () => {
    const days = dailyTotals(ENTRIES, NOW);
    expect(days).toHaveLength(30);
    expect(days[1]).toBeCloseTo(2.0);
    expect(days[14]).toBeCloseTo(2.0);
    expect(days.reduce((a, b) => a + b, 0)).toBeCloseTo(4.0);

    const shares = byProvider(ENTRIES, NOW);
    expect(shares).toEqual([
      { provider: 'p1', usd: 3.5, calls: 2, share: 0.875 },
      { provider: 'p2', usd: 0.5, calls: 1, share: 0.125 },
    ]);
  });
});
