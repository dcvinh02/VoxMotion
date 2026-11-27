import type { ComponentPropsWithRef, ReactNode } from 'react';
import { cx } from './cx';
import './Card.css';

export interface CardProps extends Omit<ComponentPropsWithRef<'section'>, 'title'> {
  title?: ReactNode;
  description?: ReactNode;
  /** Buttons shown at the bottom of the card. */
  actions?: ReactNode;
  /** Lifts slightly on hover, for clickable cards. */
  interactive?: boolean;
}

export function Card({
  title,
  description,
  actions,
  interactive,
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <section className={cx('vm-card', interactive && 'vm-card--interactive', className)} {...rest}>
      {title ? <h3 className="vm-card__title">{title}</h3> : null}
      {description ? <p className="vm-card__description">{description}</p> : null}
      {children}
      {actions ? <div className="vm-card__actions">{actions}</div> : null}
    </section>
  );
}
