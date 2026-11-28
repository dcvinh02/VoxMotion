import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PaperScene } from '../../art/PaperScene';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Icon, type IconName } from '../../components/Icon';
import { HelpButton } from '../../feedback/HelpButton';
import { ThemeScope } from '../../theme/ThemeContext';
import { StagePreview } from './StagePreview';
import './HomePage.css';

const FORMATS = [
  { id: 'vertical', ratio: '9:16', w: 9, h: 16 },
  { id: 'landscape', ratio: '16:9', w: 16, h: 9 },
  { id: 'square', ratio: '1:1', w: 1, h: 1 },
  { id: 'portrait', ratio: '4:5', w: 4, h: 5 },
] as const;

const STEPS: readonly { id: 'idea' | 'script' | 'review' | 'render'; icon: IconName }[] = [
  { id: 'idea', icon: 'sparkle' },
  { id: 'script', icon: 'wand' },
  { id: 'review', icon: 'edit' },
  { id: 'render', icon: 'export' },
];

export function HomePage({ appVersion }: { appVersion: string }) {
  const { t } = useTranslation();
  const [comingOpen, setComingOpen] = useState(false);

  return (
    <div className="vm-page vm-home" data-testid="page-home">
      <ThemeScope theme="dark" className="vm-hero">
        <div className="vm-hero__copy">
          <span className="vm-chip">
            <span className="vm-chip__dot" />
            {t('home.badge')}
            <span className="vm-chip__sep" />
            <span className="vm-mono">{appVersion}</span>
          </span>
          <h1 className="vm-hero__title">{t('home.title')}</h1>
          <p className="vm-hero__subtitle">{t('home.subtitle')}</p>
          <div className="vm-hero__actions">
            <Button
              variant="primary"
              size="lg"
              icon={<Icon name="plus" size={20} />}
              onClick={() => {
                window.location.hash = '#/projects';
              }}
              data-testid="home-create"
            >
              {t('home.create')}
            </Button>
            <Button
              variant="secondary"
              size="lg"
              icon={<Icon name="folder" size={18} />}
              onClick={() => setComingOpen(true)}
            >
              {t('home.openProject')}
            </Button>
          </div>
        </div>
        <StagePreview />
        <Dialog
          open={comingOpen}
          onClose={() => setComingOpen(false)}
          title={t('home.comingTitle')}
          description={t('home.comingBody')}
          footer={
            <Button variant="primary" onClick={() => setComingOpen(false)}>
              {t('home.comingAction')}
            </Button>
          }
        />
      </ThemeScope>

      <section className="vm-home__section" aria-labelledby="vm-home-formats">
        <header className="vm-home__section-header">
          <h2 id="vm-home-formats" className="vm-home__section-title">
            {t('home.formats.title')}
          </h2>
          <p className="vm-home__section-subtitle">{t('home.formats.subtitle')}</p>
        </header>
        <ul className="vm-formats">
          {FORMATS.map((format) => (
            <li key={format.id} className="vm-format">
              <span className="vm-format__stage">
                <span
                  className="vm-format__frame"
                  style={{ aspectRatio: `${format.w} / ${format.h}` }}
                >
                  <PaperScene animated={false} aspect={format.w / format.h} focusX={440} />
                </span>
              </span>
              <span className="vm-format__info">
                <span className="vm-format__name">{t(`home.formats.${format.id}`)}</span>
                <span className="vm-format__ratio vm-mono">{format.ratio}</span>
              </span>
              <span className="vm-format__hint">{t(`home.formats.${format.id}Hint`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="vm-home__section" aria-labelledby="vm-home-steps">
        <header className="vm-home__section-header">
          <div className="vm-home__title-row">
            <h2 id="vm-home-steps" className="vm-home__section-title">
              {t('home.steps.title')}
            </h2>
            <HelpButton topic="makeVideo" />
          </div>
          <p className="vm-home__section-subtitle">{t('home.steps.subtitle')}</p>
        </header>
        <ol className="vm-steps">
          {STEPS.map((step, index) => (
            <li key={step.id} className="vm-step">
              <span className="vm-step__top">
                <span className="vm-step__icon">
                  <Icon name={step.icon} size={20} />
                </span>
                <span className="vm-step__number vm-mono">
                  {String(index + 1).padStart(2, '0')}
                </span>
              </span>
              <span className="vm-step__title">{t(`home.steps.${step.id}.title`)}</span>
              <span className="vm-step__body">{t(`home.steps.${step.id}.body`)}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
