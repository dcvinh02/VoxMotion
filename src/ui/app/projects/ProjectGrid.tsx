import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProjectAction, ProjectCard } from '@core/project/workspace';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { Input } from '../../components/Input';
import { Dialog } from '../../components/Dialog';
import './ProjectGrid.css';

export function ProjectGrid({
  projects,
  onOpen,
  onAction,
  disabled,
}: {
  projects: ProjectCard[];
  onOpen: (card: ProjectCard) => void;
  onAction: (action: ProjectAction) => void;
  disabled: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [area, setArea] = useState<ProjectCard['area']>('projects');
  const [query, setQuery] = useState('');
  const [clean, setClean] = useState(false);
  const filtered = projects.filter(
    (item) =>
      item.area === area &&
      item.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const money = new Intl.NumberFormat(i18n.language, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 4,
  });
  return (
    <section className="vm-project-grid" aria-label={t('nav.projects')}>
      <header>
        <div role="group" aria-label={t('nav.projects')}>
          {(['projects', 'demo-projects', 'trash'] as const).map((view) => (
            <Button
              key={view}
              type="button"
              size="sm"
              aria-pressed={view === area}
              onClick={() => setArea(view)}
            >
              {t(`projectGrid.${view}`)}
            </Button>
          ))}
        </div>
        <Input
          label={t('projectGrid.search')}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button type="button" disabled={disabled} onClick={() => onAction({ action: 'import' })}>
          {t('projectGrid.import')}
        </Button>
        {area === 'trash' && (
          <Button type="button" disabled={disabled} onClick={() => setClean(true)}>
            {t('projectGrid.clean')}
          </Button>
        )}
      </header>
      {clean && (
        <Dialog
          open
          onClose={() => setClean(false)}
          title={t('projectGrid.clean')}
          description={t('projectGrid.cleanHelp')}
        >
          <Button
            onClick={() => {
              setClean(false);
              onAction({ action: 'clean' });
            }}
          >
            {t('projectGrid.clean')}
          </Button>
        </Dialog>
      )}
      {area === 'trash' && <p>{t('projectGrid.cleanHelp')}</p>}
      {filtered.length === 0 && <p>{t('projectGrid.empty')}</p>}
      <div className="vm-project-grid__cards">
        {filtered.map((card) => (
          <Card key={card.file}>
            <button
              className="vm-project-grid__cover"
              type="button"
              disabled={disabled || card.area === 'trash'}
              onClick={() => onOpen(card)}
              aria-label={card.title}
            >
              {card.cover ? <img src={card.cover} alt="" /> : <Icon name="film" size={30} />}
            </button>
            <h3>{card.title}</h3>
            <p className="vm-project-grid__meta">
              <time dateTime={card.date}>
                {new Date(card.date).toLocaleDateString(i18n.language)}
              </time>
              <span>{t(`projectGrid.${card.status}`)}</span>
              <span>
                {card.costUsd === undefined ? t('projectGrid.noCost') : money.format(card.costUsd)}
              </span>
            </p>
            {card.recovered && <p role="status">{t('projectGrid.recovered')}</p>}
            <div className="vm-project-grid__actions">
              {card.area === 'trash' ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={disabled}
                  onClick={() => onAction({ action: 'restore', file: card.file })}
                >
                  {t('projectGrid.restore')}
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    size="sm"
                    disabled={disabled || card.status === 'damaged'}
                    onClick={() => onAction({ action: 'duplicate', file: card.file })}
                  >
                    {t('projectGrid.duplicate')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={disabled || card.status === 'damaged'}
                    onClick={() => onAction({ action: 'package', file: card.file })}
                  >
                    {t('projectGrid.package')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={disabled}
                    onClick={() => onAction({ action: 'trash', file: card.file })}
                  >
                    {t('projectGrid.trash')}
                  </Button>
                </>
              )}
            </div>
          </Card>
        ))}
      </div>
    </section>
  );
}
