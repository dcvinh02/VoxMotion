import { useTranslation } from 'react-i18next';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { Icon } from '../components/Icon';
import './ConfirmDialog.css';

export interface ConfirmDialogProps {
  open: boolean;
  /** A question, e.g. "Delete scene 3?" */
  title: string;
  /** Exactly what will happen if the user confirms. Required: never ask "Are you sure?" alone. */
  consequence: string;
  /** Verb describing the action, e.g. "Delete scene" (never just "OK"). */
  confirmLabel: string;
  /** Whether the user can undo it afterwards; shown plainly in the dialog. */
  reversible: boolean;
  /** Replaces the standard "can / cannot be undone" sentence with a more precise one. */
  undoText?: string;
  tone?: 'danger' | 'default';
  onConfirm: () => void;
  onCancel: () => void;
}

/** Asks before an action with consequences and says clearly what will happen. */
export function ConfirmDialog({
  open,
  title,
  consequence,
  confirmLabel,
  reversible,
  undoText,
  tone = 'danger',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel} data-testid="confirm-cancel">
            {t('confirm.cancel')}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            onClick={onConfirm}
            data-testid="confirm-accept"
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="vm-confirm">
        <p className="vm-eyebrow">{t('confirm.consequence')}</p>
        <p className="vm-confirm__consequence">{consequence}</p>
        <p
          className={
            reversible ? 'vm-confirm__undo' : 'vm-confirm__undo vm-confirm__undo--permanent'
          }
          data-testid="confirm-reversibility"
        >
          <Icon name={reversible ? 'undo' : 'alert'} size={16} />
          {undoText ?? (reversible ? t('confirm.reversible') : t('confirm.irreversible'))}
        </p>
      </div>
    </Dialog>
  );
}
