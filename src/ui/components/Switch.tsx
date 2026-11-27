import { useId, type ReactNode } from 'react';
import { cx } from './cx';
import './Switch.css';

export interface SwitchProps {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
  'data-testid'?: string;
}

export function Switch({
  label,
  checked,
  onChange,
  description,
  disabled,
  className,
  'data-testid': testId,
}: SwitchProps) {
  const id = useId();
  return (
    <div className={cx('vm-switch', disabled && 'vm-switch--disabled', className)}>
      <button
        type="button"
        role="switch"
        id={id}
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-description` : undefined}
        disabled={disabled}
        className="vm-switch__track"
        onClick={() => onChange(!checked)}
        data-testid={testId}
      >
        <span className="vm-switch__thumb" />
      </button>
      <div className="vm-switch__text">
        <label id={`${id}-label`} htmlFor={id} className="vm-switch__label">
          {label}
        </label>
        {description ? (
          <span id={`${id}-description`} className="vm-switch__description">
            {description}
          </span>
        ) : null}
      </div>
    </div>
  );
}
