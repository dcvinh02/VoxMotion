import { useId, type ComponentPropsWithRef, type ReactNode } from 'react';
import { cx } from './cx';
import { Icon } from './Icon';
import './Select.css';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends ComponentPropsWithRef<'select'> {
  label: ReactNode;
  hint?: ReactNode;
  /** Options; or pass <option> children for custom content. */
  options?: readonly SelectOption[];
}

/** A native select (keyboard, screen readers and system pickers keep working) in the app's style. */
export function Select({ label, hint, options, id, className, children, ...rest }: SelectProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  const hintId = hint ? `${selectId}-hint` : undefined;
  return (
    <div className={cx('vm-field', 'vm-select', className)}>
      <label className="vm-field__label" htmlFor={selectId}>
        {label}
      </label>
      <span className="vm-select__wrap">
        <select id={selectId} className="vm-select__input" aria-describedby={hintId} {...rest}>
          {options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
          {children}
        </select>
        <Icon name="chevronDown" size={16} className="vm-select__chevron" />
      </span>
      {hint ? (
        <p id={hintId} className="vm-field__hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
