import { useId, type ComponentPropsWithRef, type ReactNode } from 'react';
import { cx } from './cx';
import './Input.css';

export interface InputProps extends Omit<ComponentPropsWithRef<'input'>, 'children'> {
  label: ReactNode;
  hint?: ReactNode;
  /** Error message; marks the field invalid when set. */
  error?: ReactNode;
}

export function Input({ label, hint, error, id, className, ...rest }: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cx('vm-field', error ? 'vm-field--invalid' : null, className)}>
      <label className="vm-field__label" htmlFor={inputId}>
        {label}
      </label>
      <input
        id={inputId}
        className="vm-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
      {error ? (
        <p id={errorId} className="vm-field__error">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="vm-field__hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
