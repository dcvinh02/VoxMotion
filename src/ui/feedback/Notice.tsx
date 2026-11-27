import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { NoticeLevel } from '@core/errors';
import { Button } from '../components/Button';
import { cx } from '../components/cx';
import { Icon, type IconName } from '../components/Icon';
import { useAppServices } from './services';
import type { NoticeContent } from './types';
import './Notice.css';

const LEVEL_ICON: Record<NoticeLevel, IconName> = {
  info: 'info',
  success: 'checkCircle',
  warning: 'alert',
  error: 'alertOctagon',
};

export interface NoticeProps extends NoticeContent {
  /** Called after an action's own onClick, with its id. */
  onAction?: (id: string) => void;
  /** Shows a close button. */
  onClose?: () => void;
  /** Tighter layout for toasts and the task center. */
  compact?: boolean;
  className?: string;
  'data-testid'?: string;
}

/** A message following the notification standard: title, why, impact and actions. */
export function Notice({
  level,
  title,
  reason,
  impact,
  actions,
  details,
  onAction,
  onClose,
  compact,
  className,
  'data-testid': testId,
}: NoticeProps) {
  const { t } = useTranslation();
  const { copyText } = useAppServices();
  const titleId = useId();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const urgent = level === 'error' || level === 'warning';
  return (
    <section
      role={urgent ? 'alert' : 'status'}
      aria-labelledby={titleId}
      className={cx('vm-notice', `vm-notice--${level}`, compact && 'vm-notice--compact', className)}
      data-level={level}
      data-testid={testId}
    >
      <span className="vm-notice__icon">
        <Icon name={LEVEL_ICON[level]} size={compact ? 18 : 22} />
      </span>
      <div className="vm-notice__body">
        <p className="vm-notice__level">{t(`notice.levels.${level}`)}</p>
        <h3 id={titleId} className="vm-notice__title">
          {title}
        </h3>
        <dl className="vm-notice__facts">
          <div className="vm-notice__fact">
            <dt>{t('notice.why')}</dt>
            <dd data-part="reason">{reason}</dd>
          </div>
          <div className="vm-notice__fact">
            <dt>{t('notice.impact')}</dt>
            <dd data-part="impact">{impact}</dd>
          </div>
        </dl>
        <div className="vm-notice__actions">
          {actions.map((action, index) => (
            <Button
              key={action.id}
              size="sm"
              variant={(action.primary ?? index === 0) ? 'primary' : 'secondary'}
              onClick={() => {
                action.onClick?.();
                onAction?.(action.id);
              }}
              data-action={action.id}
            >
              {action.label}
            </Button>
          ))}
        </div>
        {details ? (
          <details className="vm-notice__details">
            <summary>{t('notice.details')}</summary>
            <pre className="vm-mono">{details}</pre>
            <Button
              size="sm"
              variant="ghost"
              icon={<Icon name={copied ? 'check' : 'copy'} size={16} />}
              onClick={() => {
                void copyText(details).then(() => setCopied(true));
              }}
            >
              {copied ? t('notice.copied') : t('notice.copy')}
            </Button>
          </details>
        ) : null}
      </div>
      {onClose ? (
        <Button
          className="vm-notice__close"
          variant="ghost"
          size="sm"
          icon={<Icon name="close" size={16} />}
          aria-label={t('notice.close')}
          onClick={onClose}
        />
      ) : null}
    </section>
  );
}
