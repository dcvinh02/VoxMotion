import type { AiState } from '@core/ai';

export type CostEntry = AiState['history'][number];
export type BudgetStatus = 'unset' | 'ok' | 'near' | 'blocked';

/** Same rules as the main process: warn from 80 %, block at 100 % (a cap of 0 blocks paid work). */
export function budgetStatus(spent: number, limitUsd: number): BudgetStatus {
  if (limitUsd <= 0) return 'unset';
  if (spent >= limitUsd) return 'blocked';
  if (spent >= limitUsd * 0.8) return 'near';
  return 'ok';
}

export function inMonth(entries: readonly CostEntry[], now: Date): CostEntry[] {
  return entries.filter((entry) => {
    const date = new Date(entry.date);
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  });
}

/** USD per day of the month that `now` falls in (index 0 = day 1). */
export function dailyTotals(entries: readonly CostEntry[], now: Date): number[] {
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const totals = Array.from({ length: days }, () => 0);
  for (const entry of inMonth(entries, now)) {
    const day = new Date(entry.date).getDate() - 1;
    totals[day] = (totals[day] ?? 0) + entry.usd;
  }
  return totals;
}

export interface ProviderShare {
  provider: string;
  usd: number;
  calls: number;
  share: number;
}

/** Spending per provider this month, largest first. */
export function byProvider(entries: readonly CostEntry[], now: Date): ProviderShare[] {
  const month = inMonth(entries, now);
  const total = month.reduce((sum, entry) => sum + entry.usd, 0);
  const map = new Map<string, { usd: number; calls: number }>();
  for (const entry of month) {
    const current = map.get(entry.provider) ?? { usd: 0, calls: 0 };
    map.set(entry.provider, { usd: current.usd + entry.usd, calls: current.calls + 1 });
  }
  return [...map.entries()]
    .map(([provider, value]) => ({ provider, ...value, share: total > 0 ? value.usd / total : 0 }))
    .sort((a, b) => b.usd - a.usd);
}
