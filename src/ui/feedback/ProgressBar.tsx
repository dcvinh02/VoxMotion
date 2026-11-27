import { cx } from '../components/cx';
import './ProgressBar.css';

export interface ProgressBarProps {
  /** 0–1, or null when it cannot be measured. */
  value: number | null;
  /** Accessible name. */
  label: string;
  /** Text read out by screen readers, e.g. "45%, about 12 seconds left". */
  valueText?: string;
  className?: string;
}

export function ProgressBar({ value, label, valueText, className }: ProgressBarProps) {
  const percent = value === null ? null : Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent ?? undefined}
      aria-valuetext={valueText}
      className={cx('vm-progress', percent === null && 'vm-progress--indeterminate', className)}
    >
      <span
        className="vm-progress__fill"
        style={percent === null ? undefined : { width: `${percent}%` }}
      />
    </div>
  );
}
