import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useResolvedTheme } from '../theme/ThemeContext';
import { Button } from './Button';
import { Icon } from './Icon';
import './Dialog.css';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Action buttons, shown at the bottom right. */
  footer?: ReactNode;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({ open, onClose, title, description, children, footer }: DialogProps) {
  const { t } = useTranslation();
  const theme = useResolvedTheme();
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    // Focus the first control in the content or footer; the close button is a last resort.
    const nodes = Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = nodes.find((node) => !node.closest('.vm-dialog__header'));
    (first ?? panel)?.focus();
    return () => previouslyFocused?.focus?.();
  }, [open]);

  if (!open) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !panelRef.current) return;
    const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    const firstNode = nodes[0];
    const lastNode = nodes[nodes.length - 1];
    if (!firstNode || !lastNode) return;
    if (event.shiftKey && document.activeElement === firstNode) {
      event.preventDefault();
      lastNode.focus();
    } else if (!event.shiftKey && document.activeElement === lastNode) {
      event.preventDefault();
      firstNode.focus();
    }
  };

  return createPortal(
    <div data-theme={theme} className="vm-dialog-root">
      <div className="vm-dialog__overlay" onClick={() => onClose()} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className="vm-dialog"
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className="vm-dialog__header">
          <h2 id={titleId} className="vm-dialog__title">
            {title}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            icon={<Icon name="close" size={18} />}
            aria-label={t('common.close')}
            onClick={() => onClose()}
          />
        </div>
        {description ? (
          <p id={descriptionId} className="vm-dialog__description">
            {description}
          </p>
        ) : null}
        {children ? <div className="vm-dialog__body">{children}</div> : null}
        {footer ? <div className="vm-dialog__footer">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
