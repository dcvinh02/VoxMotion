import { useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from './cx';
import './SegmentedControl.css';

export interface SegmentOption<T extends string = string> {
  id: T;
  /** Visible text, or the accessible name when `iconOnly` is set. */
  label: string;
  /** Short text shown instead of the label (e.g. "VI"); the label stays the accessible name. */
  short?: string;
  icon?: ReactNode;
  iconOnly?: boolean;
}

export interface SegmentedControlProps<T extends string = string> {
  /** Accessible name of the group. */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
  'data-testid'?: string;
}

/** A row of mutually exclusive choices (radio group) with a sliding highlight. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  size = 'md',
  fullWidth,
  className,
  'data-testid': testId,
}: SegmentedControlProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(
    0,
    options.findIndex((option) => option.id === value),
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    const option = options[next];
    if (!option) return;
    onChange(option.id);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx(
        'vm-segmented',
        `vm-segmented--${size}`,
        fullWidth && 'vm-segmented--full',
        className,
      )}
      style={{ '--vm-seg-count': options.length, '--vm-seg-index': index } as CSSProperties}
      onKeyDown={onKeyDown}
      data-testid={testId}
    >
      <span className="vm-segmented__thumb" aria-hidden="true" />
      {options.map((option, i) => {
        const checked = option.id === value;
        return (
          <button
            key={option.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={option.iconOnly || option.short ? option.label : undefined}
            title={option.iconOnly ? option.label : undefined}
            tabIndex={checked ? 0 : -1}
            className={cx('vm-segmented__option', checked && 'vm-segmented__option--checked')}
            onClick={() => onChange(option.id)}
            data-testid={testId ? `${testId}-${option.id}` : undefined}
          >
            {option.icon ? <span className="vm-segmented__icon">{option.icon}</span> : null}
            {option.iconOnly ? null : <span>{option.short ?? option.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
