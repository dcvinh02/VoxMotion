import type { ComponentPropsWithRef, ReactNode } from 'react';
import { cx } from './cx';
import './Button.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Icon shown before the text. */
  icon?: ReactNode;
  fullWidth?: boolean;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  fullWidth,
  className,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'vm-button',
        `vm-button--${variant}`,
        `vm-button--${size}`,
        fullWidth && 'vm-button--full',
        !children && 'vm-button--icon-only',
        className,
      )}
      {...rest}
    >
      {icon ? <span className="vm-button__icon">{icon}</span> : null}
      {children ? <span className="vm-button__label">{children}</span> : null}
    </button>
  );
}
