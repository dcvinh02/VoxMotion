import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, THEME_PREFERENCES, type ThemePreference } from '@core/index';
import { cx } from '../components/cx';
import { Icon, type IconName } from '../components/Icon';
import { SegmentedControl } from '../components/SegmentedControl';
import { ThemeScope } from '../theme/ThemeContext';
import { LOGS_ROUTE, NAV_ROUTES, routeHref, type DevPage, type NavRoute } from './routes';
import type { Preferences } from './usePreferences';

export interface SidebarProps {
  current: string;
  showLogTab: boolean;
  devPages: readonly DevPage[];
  preferences: Preferences;
  appVersion: string;
}

const THEME_ICONS: Record<ThemePreference, IconName> = {
  light: 'sun',
  dark: 'moon',
  system: 'monitor',
};
const THEME_ORDER: readonly ThemePreference[] = ['light', 'dark', 'system'];

export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect x="4" y="5" width="26" height="25" rx="8" fill="#000" opacity="0.35" />
      <rect x="1.5" y="2" width="26" height="25" rx="8" fill="#F5C518" />
      <path
        d="M11.5 9.2v11.6c0 .8.9 1.3 1.6.9l9.2-5.8c.6-.4.6-1.3 0-1.7l-9.2-5.8c-.7-.5-1.6 0-1.6.8z"
        fill="#111111"
      />
    </svg>
  );
}

function NavLink({
  route,
  current,
  label,
  badge,
}: {
  route: { id: string; icon: IconName };
  current: string;
  label: string;
  badge?: string;
}) {
  const active = current === route.id;
  return (
    <li>
      <a
        href={routeHref(route.id)}
        className={cx('vm-nav__link', active && 'vm-nav__link--active')}
        aria-current={active ? 'page' : undefined}
        data-testid={`nav-${route.id}`}
      >
        <span className="vm-nav__icon">
          <Icon name={route.icon} size={18} />
        </span>
        <span className="vm-nav__label">{label}</span>
        {badge ? <span className="vm-nav__badge">{badge}</span> : null}
      </a>
    </li>
  );
}

export function Sidebar({ current, showLogTab, devPages, preferences, appVersion }: SidebarProps) {
  const { t } = useTranslation();
  const group = (name: NavRoute['group']) => NAV_ROUTES.filter((route) => route.group === name);

  return (
    <ThemeScope theme="dark" className="vm-sidebar-scope">
      <aside className="vm-sidebar" data-testid="sidebar">
        <div className="vm-sidebar__brand vm-drag">
          <LogoMark />
          <div className="vm-sidebar__brand-text">
            <span className="vm-sidebar__brand-name">{t('app.name')}</span>
            <span className="vm-sidebar__version vm-mono">
              {t('app.version', { version: appVersion })}
            </span>
          </div>
        </div>

        <nav className="vm-nav" aria-label={t('nav.label')}>
          <div className="vm-nav__group">
            <p className="vm-eyebrow vm-nav__heading" id="vm-nav-create">
              {t('nav.groups.create')}
            </p>
            <ul className="vm-nav__list" aria-labelledby="vm-nav-create">
              {group('create').map((route) => (
                <NavLink
                  key={route.id}
                  route={route}
                  current={current}
                  label={t(`nav.${route.id}`)}
                />
              ))}
            </ul>
          </div>
          <div className="vm-nav__group">
            <p className="vm-eyebrow vm-nav__heading" id="vm-nav-publish">
              {t('nav.groups.publish')}
            </p>
            <ul className="vm-nav__list" aria-labelledby="vm-nav-publish">
              {group('publish').map((route) => (
                <NavLink
                  key={route.id}
                  route={route}
                  current={current}
                  label={t(`nav.${route.id}`)}
                />
              ))}
            </ul>
          </div>
          {devPages.length > 0 ? (
            <div className="vm-nav__group">
              <p className="vm-eyebrow vm-nav__heading" id="vm-nav-dev">
                {t('nav.groups.dev')}
              </p>
              <ul className="vm-nav__list" aria-labelledby="vm-nav-dev">
                {devPages.map((page) => (
                  <NavLink
                    key={page.id}
                    route={page}
                    current={current}
                    label={t(`nav.${page.id}`)}
                    badge={t('nav.devBadge')}
                  />
                ))}
              </ul>
            </div>
          ) : null}
          <ul className="vm-nav__list vm-nav__list--bottom">
            {showLogTab ? (
              <NavLink route={LOGS_ROUTE} current={current} label={t('nav.logs')} />
            ) : null}
            {group('system').map((route) => (
              <NavLink
                key={route.id}
                route={route}
                current={current}
                label={t(`nav.${route.id}`)}
              />
            ))}
          </ul>
        </nav>

        <div className="vm-sidebar__prefs">
          <SegmentedControl
            data-testid="language"
            size="sm"
            fullWidth
            label={t('preferences.language')}
            value={preferences.language}
            onChange={preferences.setLanguage}
            options={SUPPORTED_LANGUAGES.map((code) => ({
              id: code,
              label: t(`preferences.languageNames.${code}`),
              short: t(`preferences.languageShort.${code}`),
            }))}
          />
          <SegmentedControl
            data-testid="theme"
            size="sm"
            fullWidth
            label={t('preferences.theme')}
            value={preferences.themePreference}
            onChange={preferences.setThemePreference}
            options={THEME_ORDER.filter((pref) => THEME_PREFERENCES.includes(pref)).map((pref) => ({
              id: pref,
              label: t(`preferences.themes.${pref}`),
              icon: <Icon name={THEME_ICONS[pref]} size={16} />,
              iconOnly: true,
            }))}
          />
        </div>
      </aside>
    </ThemeScope>
  );
}
