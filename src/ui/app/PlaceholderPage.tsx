import { useTranslation } from 'react-i18next';
import { Icon } from '../components/Icon';
import { NAV_ROUTES, type PlaceholderRouteId } from './routes';

const UPCOMING = ['one', 'two', 'three'] as const;

/** Faded outline of the future screen: a grid of frames or a list of rows. */
const GHOST_LAYOUT: Record<PlaceholderRouteId, 'grid' | 'rows'> = {
  projects: 'grid',
  library: 'grid',
  brand: 'rows',
  posts: 'rows',
};

function GhostPreview({ layout }: { layout: 'grid' | 'rows' }) {
  const items = Array.from({ length: layout === 'grid' ? 8 : 4 }, (_, i) => i);
  return (
    <div className={`vm-ghost vm-ghost--${layout}`} aria-hidden="true">
      {items.map((i) => (
        <span key={i} className="vm-ghost__item">
          <span className="vm-ghost__media" />
          <span className="vm-ghost__line" />
          <span className="vm-ghost__line vm-ghost__line--short" />
        </span>
      ))}
    </div>
  );
}

/** Temporary page: title, a short note and what is coming, until the real screen is built. */
export function PlaceholderPage({ id }: { id: PlaceholderRouteId }) {
  const { t } = useTranslation();
  const route = NAV_ROUTES.find((r) => r.id === id);
  const icon = route?.icon ?? 'film';
  return (
    <div className="vm-page" data-testid={`page-${id}`}>
      <header className="vm-page__header">
        <h1 className="vm-page__title">{t(`nav.${id}`)}</h1>
        <p className="vm-page__description">{t(`pages.${id}.description`)}</p>
      </header>

      <section className="vm-empty">
        <div className="vm-empty__art" aria-hidden="true">
          <span className="vm-empty__sheet vm-empty__sheet--back" />
          <span className="vm-empty__sheet vm-empty__sheet--mid" />
          <span className="vm-empty__frame">
            <span className="vm-empty__sprockets" />
            <span className="vm-empty__icon">
              <Icon name={icon} size={34} />
            </span>
            <span className="vm-empty__sprockets" />
          </span>
        </div>
        <div className="vm-empty__copy">
          <h2 className="vm-empty__title">{t('pages.placeholderTitle')}</h2>
          <p className="vm-empty__text">{t('pages.placeholder')}</p>
          <p className="vm-eyebrow vm-empty__label">{t('pages.upcomingLabel')}</p>
          <ul className="vm-empty__list">
            {UPCOMING.map((key) => (
              <li key={key} className="vm-empty__item">
                <Icon name="sparkle" size={16} />
                {t(`pages.${id}.upcoming.${key}`)}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <GhostPreview layout={GHOST_LAYOUT[id]} />
    </div>
  );
}
