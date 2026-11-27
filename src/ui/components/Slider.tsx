import { useId, type CSSProperties, type ReactNode } from 'react';
import { cx } from './cx';
import './Slider.css';

export interface SliderProps {
  label: ReactNode;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  /** Formats the number shown next to the label (and read by screen readers). */
  formatValue?: (value: number) => string;
  className?: string;
}

export function Slider({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  disabled,
  formatValue = String,
  className,
}: SliderProps) {
  const id = useId();
  const percent = max === min ? 0 : ((value - min) / (max - min)) * 100;
  const text = formatValue(value);
  return (
    <div className={cx('vm-slider', disabled && 'vm-slider--disabled', className)}>
      <div className="vm-slider__header">
        <label htmlFor={id} className="vm-slider__label">
          {label}
        </label>
        <output htmlFor={id} className="vm-slider__value">
          {text}
        </output>
      </div>
      <input
        id={id}
        type="range"
        className="vm-slider__input"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={text}
        style={{ '--vm-slider-fill': `${percent}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}
