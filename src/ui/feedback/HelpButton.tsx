import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/Button';
import { cx } from '../components/cx';
import { Dialog } from '../components/Dialog';
import { helpStepKeys, helpTitleKey, type HelpTopicId } from './helpTopics';
import { translate } from './types';
import './HelpButton.css';

export interface HelpButtonProps {
  topic: HelpTopicId;
  className?: string;
}

/** The (?) button placed next to harder tools. Opens a short 3–5 step guide. */
export function HelpButton({ topic, className }: HelpButtonProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const title = t(helpTitleKey(topic));
  return (
    <>
      <button
        type="button"
        className={cx('vm-help', className)}
        aria-label={t('help.open', { topic: title })}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        data-testid={`help-${topic}`}
      >
        ?
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description={t('help.quickGuide')}
        footer={
          <Button variant="primary" onClick={() => setOpen(false)}>
            {t('help.gotIt')}
          </Button>
        }
      >
        <ol className="vm-help__steps" data-testid={`help-steps-${topic}`}>
          {helpStepKeys(topic).map((key, index) => (
            <li key={key} className="vm-help__step">
              <span className="vm-help__number vm-mono">{index + 1}</span>
              <span>{translate(t, key)}</span>
            </li>
          ))}
        </ol>
      </Dialog>
    </>
  );
}
