import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../../components/cx';

export interface DailyChartProps {
  /** USD per day, index 0 = day 1. */
  values: readonly number[];
  /** Day of the month today (1-based). */
  today: number;
  format: (usd: number) => string;
}

/**
 * Spending per day this month. One series (no legend), thin bars with 4 px rounded tops on a
 * shared baseline, a recessive axis and a tooltip on hover or keyboard focus.
 */
export function DailyChart({ values, today, format }: DailyChartProps) {
  const { t } = useTranslation();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...values, 0);
  const ticks = new Set([1, 8, 15, 22, values.length]);
  const active = hover === null ? null : { day: hover + 1, usd: values[hover] ?? 0 };

  return (
    <div className="vm-chart" data-testid="cost-chart">
      <span className="vm-chart__max vm-mono">{format(max)}</span>
      <div className="vm-chart__plot" role="list" aria-label={t('costsPage.chartLabel')}>
        {values.map((usd, i) => (
          <div
            key={i}
            role="listitem"
            tabIndex={0}
            aria-label={`${t('costsPage.day', { day: i + 1 })}: ${format(usd)}`}
            className={cx('vm-chart__col', i + 1 === today && 'vm-chart__col--today')}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
          >
            {usd > 0 ? (
              <span
                className="vm-chart__bar"
                style={{ height: `${Math.max(3, (usd / max) * 100)}%` }}
              />
            ) : null}
          </div>
        ))}
        {active ? (
          <div
            className="vm-chart__tip"
            role="tooltip"
            style={{
              left: `${Math.min(90, Math.max(10, ((active.day - 0.5) / values.length) * 100))}%`,
            }}
          >
            <strong className="vm-mono">{format(active.usd)}</strong>
            <span>{t('costsPage.day', { day: active.day })}</span>
          </div>
        ) : null}
      </div>
      <div className="vm-chart__axis vm-mono" aria-hidden="true">
        {values.map((_, i) => (
          <span key={i} className={cx(i + 1 === today && 'vm-chart__today')}>
            {ticks.has(i + 1) || i + 1 === today ? i + 1 : ''}
          </span>
        ))}
      </div>
    </div>
  );
}
