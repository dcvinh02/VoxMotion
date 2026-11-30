import { describe, expect, it } from 'vitest';
import { budgetStatus, byProvider, dailyTotals, inMonth } from './costStats';

const NOW = new Date(2026, 10, 28, 12);
const at = (month: number, day: number) => new Date(2026, month, day, 9).toISOString();
const history = [
  { provider: 'a', model: 'm1', usd: 0.5, date: at(10, 1) },
  { provider: 'b', model: 'm2', usd: 1.5, date: at(10, 1) },
  { provider: 'a', model: 'm1', usd: 2, date: at(10, 28) },
  { provider: 'a', model: 'm1', usd: 9, date: at(9, 30) },
];

describe('cost statistics', () => {
  it('follows the 80 % / 100 % rules and treats a cap of 0 as not set', () => {
    expect(budgetStatus(0, 0)).toBe('unset');
    expect(budgetStatus(1, 10)).toBe('ok');
    expect(budgetStatus(8, 10)).toBe('near');
    expect(budgetStatus(10, 10)).toBe('blocked');
  });

  it('keeps only this month and totals each day', () => {
    expect(inMonth(history, NOW)).toHaveLength(3);
    const days = dailyTotals(history, NOW);
    expect(days).toHaveLength(30);
    expect(days[0]).toBe(2);
    expect(days[27]).toBe(2);
    expect(days.reduce((a, b) => a + b, 0)).toBe(4);
  });

  it('ranks providers by spending with their share', () => {
    expect(byProvider(history, NOW)).toEqual([
      { provider: 'a', usd: 2.5, calls: 2, share: 0.625 },
      { provider: 'b', usd: 1.5, calls: 1, share: 0.375 },
    ]);
    expect(byProvider([], NOW)).toEqual([]);
  });
});
