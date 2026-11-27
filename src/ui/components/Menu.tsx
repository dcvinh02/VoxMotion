import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { cx } from './cx';
import { Icon } from './Icon';
import './Menu.css';

export interface MenuItem {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
}

export interface MenuProps {
  /** Text on the button that opens the menu. */
  label: ReactNode;
  items: MenuItem[];
  onSelect: (id: string) => void;
  /** When set, items behave like radio options and this one is checked. */
  selectedId?: string;
  icon?: ReactNode;
  placement?: 'bottom' | 'top';
  align?: 'start' | 'end';
  className?: string;
  triggerClassName?: string;
  'data-testid'?: string;
}

export function Menu({
  label,
  items,
  onSelect,
  selectedId,
  icon,
  placement = 'bottom',
  align = 'start',
  className,
  triggerClassName,
  'data-testid': testId,
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const radio = selectedId !== undefined;

  const enabledIndexes = items.flatMap((item, i) => (item.disabled ? [] : [i]));

  const focusItem = (index: number | undefined) => {
    if (index !== undefined) itemRefs.current[index]?.focus();
  };

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    const selectedIndex = items.findIndex((item) => item.id === selectedId && !item.disabled);
    focusItem(selectedIndex >= 0 ? selectedIndex : enabledIndexes[0]);
    // Focus only when the menu opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = itemRefs.current.findIndex((el) => el === document.activeElement);
    const pos = enabledIndexes.indexOf(current);
    const count = enabledIndexes.length;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusItem(enabledIndexes[(pos + 1) % count]);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusItem(enabledIndexes[(pos - 1 + count) % count]);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusItem(enabledIndexes[0]);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusItem(enabledIndexes[count - 1]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Tab') {
      close(false);
    }
  };

  const choose = (item: MenuItem) => {
    if (item.disabled) return;
    onSelect(item.id);
    close(true);
  };

  return (
    <div ref={rootRef} className={cx('vm-menu', className)}>
      <button
        ref={triggerRef}
        type="button"
        className={cx('vm-menu__trigger', triggerClassName)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKeyDown}
        data-testid={testId}
      >
        {icon ? <span className="vm-menu__trigger-icon">{icon}</span> : null}
        <span className="vm-menu__trigger-label">{label}</span>
        <Icon name="chevronDown" size={16} className="vm-menu__chevron" />
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          className={cx(
            'vm-menu__popup',
            `vm-menu__popup--${placement}`,
            `vm-menu__popup--${align}`,
          )}
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item, index) => {
            const checked = radio ? item.id === selectedId : undefined;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                type="button"
                role={radio ? 'menuitemradio' : 'menuitem'}
                aria-checked={checked}
                aria-disabled={item.disabled || undefined}
                tabIndex={-1}
                className={cx(
                  'vm-menu__item',
                  item.danger && 'vm-menu__item--danger',
                  checked && 'vm-menu__item--checked',
                )}
                onClick={() => choose(item)}
                data-testid={testId ? `${testId}-option-${item.id}` : undefined}
              >
                {item.icon ? <span className="vm-menu__item-icon">{item.icon}</span> : null}
                <span className="vm-menu__item-label">{item.label}</span>
                {checked ? <Icon name="check" size={16} className="vm-menu__check" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
