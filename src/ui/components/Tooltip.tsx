import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cx } from './cx';
import './Tooltip.css';

interface TriggerProps {
  'aria-describedby'?: string;
}

export interface TooltipProps {
  content: ReactNode;
  /** One focusable element, such as a Button. */
  children: ReactElement<TriggerProps>;
  placement?: 'top' | 'bottom';
  /** Delay before showing on hover, in ms. Keyboard focus shows it at once. */
  delay?: number;
}

export function Tooltip({ content, children, placement = 'top', delay = 400 }: TooltipProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
  };
  const show = (wait: number) => {
    clear();
    timer.current = setTimeout(() => setVisible(true), wait);
  };
  const hide = () => {
    clear();
    setVisible(false);
  };

  useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setVisible(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const describedBy = cx(children.props['aria-describedby'], visible && id) || undefined;
  const trigger = cloneElement(children, { 'aria-describedby': describedBy });

  return (
    <span
      className="vm-tooltip-anchor"
      onMouseEnter={() => show(delay)}
      onMouseLeave={hide}
      onFocus={() => show(0)}
      onBlur={hide}
    >
      {trigger}
      {visible ? (
        <span id={id} role="tooltip" className={cx('vm-tooltip', `vm-tooltip--${placement}`)}>
          {content}
        </span>
      ) : null}
    </span>
  );
}
