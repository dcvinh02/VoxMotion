import { ScriptPage } from './projects/ScriptPage';
import { StudioWindow } from './projects/StudioWindow';
import { LibraryPage } from './library/LibraryPage';
import { BrandPage } from './brand/BrandPage';
import { PostsPage } from './posts/PostsPage';
import { Suspense, useCallback, useEffect, useMemo } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import type { i18n } from 'i18next';
import type { BootstrapInfo, ErrorActionId } from '@core/index';
import type { VoxMotionApi } from '../../preload/api';
import { FeedbackProviders } from '../feedback/FeedbackProviders';
import { toFriendlyError } from '../feedback/friendlyError';
import { NoticeToasts, useNotices } from '../feedback/NoticeCenter';
import { TaskCenter } from '../feedback/TaskCenter';
import { ThemeProvider } from '../theme/ThemeContext';
import { HomePage } from './home/HomePage';
import { AiPage } from './ai/AiPage';
import { CostsPage } from './costs/CostsPage';
import { LogsPage } from './logs/LogsPage';
import { SettingsPage } from './settings/SettingsPage';
import { isLogShortcut, shortcutEvent, useActivityLog } from './useActivityLog';
import { PlaceholderPage } from './PlaceholderPage';
import {
  DEFAULT_ROUTE,
  LOGS_ROUTE,
  NAV_ROUTES,
  routeHref,
  type DevPage,
  type PlaceholderRouteId,
} from './routes';
import { Sidebar } from './Sidebar';
import { useHashRoute } from './useHashRoute';
import { usePreferences, type Preferences } from './usePreferences';
import './App.css';

export interface AppProps {
  api: VoxMotionApi;
  bootstrap: BootstrapInfo;
  i18n: i18n;
  /** Development-only pages; always empty in release builds. */
  devPages?: readonly DevPage[];
}

const NO_DEV_PAGES: readonly DevPage[] = [];

export function App({ api, bootstrap, i18n, devPages = NO_DEV_PAGES }: AppProps) {
  const services = useMemo(
    () => ({ copyText: (text: string) => api.copyText(text), log: api.log }),
    [api],
  );
  return (
    <I18nextProvider i18n={i18n}>
      <FeedbackProviders services={services}>
        <AppWithPreferences api={api} bootstrap={bootstrap} i18n={i18n} devPages={devPages} />
      </FeedbackProviders>
    </I18nextProvider>
  );
}

function AppWithPreferences({ api, bootstrap, i18n, devPages }: Required<AppProps>) {
  const { t } = useTranslation();
  const notices = useNotices();

  const onSaveError = useCallback(
    (error: unknown, retry: () => void) => {
      notices.show(
        toFriendlyError(error, t, {
          title: t('preferences.saveFailed.title'),
          impact: t('preferences.saveFailed.impact'),
          onAction: (id) => {
            if (id === 'retry') retry();
            else if (id === 'openDataFolder') void api.openDataFolder();
          },
        }),
      );
    },
    [notices, t, api],
  );

  const preferences = usePreferences(api, bootstrap, i18n, onSaveError);
  useActivityLog(api.log);

  /** What the suggested actions in error messages do, app-wide. */
  const onErrorAction = useCallback(
    (id: ErrorActionId) => {
      if (id === 'openSettings') window.location.hash = routeHref('settings');
      else if (id === 'chooseModel') window.location.hash = routeHref('ai');
      else if (id === 'openDataFolder') void api.openDataFolder();
    },
    [api],
  );

  return (
    <ThemeProvider value={preferences.theme}>
      <Shell
        api={api}
        platform={bootstrap.platform}
        devPages={devPages}
        preferences={preferences}
        appVersion={bootstrap.appVersion}
        mockMode={bootstrap.mockMode}
        onErrorAction={onErrorAction}
      />
    </ThemeProvider>
  );
}

const MAIN_IDS = NAV_ROUTES.map((route) => route.id);

interface ShellProps {
  api: VoxMotionApi;
  platform: BootstrapInfo['platform'];
  devPages: readonly DevPage[];
  preferences: Preferences;
  appVersion: string;
  mockMode?: boolean;
  onErrorAction: (id: ErrorActionId) => void;
}

function studioFileFromHash(): string | null {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash.startsWith('/studio')) return null;
  const query = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
  return new URLSearchParams(query).get('file') ?? '';
}

function Shell({
  api,
  platform,
  devPages,
  preferences,
  appVersion,
  mockMode,
  onErrorAction,
}: ShellProps) {
  const { t } = useTranslation();
  const studioFile = studioFileFromHash();
  const { showLogTab, setShowLogTab } = preferences;
  const ids: string[] = [
    ...MAIN_IDS,
    ...(showLogTab ? [LOGS_ROUTE.id] : []),
    ...devPages.map((page) => page.id),
  ];
  const route = useHashRoute(ids, DEFAULT_ROUTE);
  const devPage = devPages.find((page) => page.id === route);

  // Ctrl/Cmd+Shift+L shows the hidden Logs tab (and opens it), or hides it again.
  useEffect(() => {
    if (studioFile !== null) return;
    const onKey = (event: KeyboardEvent) => {
      if (!isLogShortcut(event, platform === 'darwin')) return;
      event.preventDefault();
      api.log(shortcutEvent(!showLogTab));
      if (showLogTab) {
        setShowLogTab(false);
        if (window.location.hash === routeHref(LOGS_ROUTE.id))
          window.location.hash = routeHref(DEFAULT_ROUTE);
      } else {
        setShowLogTab(true);
        window.location.hash = routeHref(LOGS_ROUTE.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [api, platform, showLogTab, setShowLogTab, studioFile]);

  if (studioFile !== null) {
    return (
      <div className="vm-studio-app">
        <StudioWindow api={api} file={studioFile} />
        <NoticeToasts />
        <TaskCenter onErrorAction={onErrorAction} />
      </div>
    );
  }

  let page;
  if (devPage) {
    page = (
      <Suspense fallback={null}>
        <devPage.Component />
      </Suspense>
    );
  } else if (route === 'home') {
    page = <HomePage appVersion={appVersion} />;
  } else if (route === 'projects') {
    page = <ScriptPage api={api} mock={mockMode} />;
  } else if (route === 'library') {
    page = <LibraryPage api={api} />;
  } else if (route === 'brand') {
    page = <BrandPage api={api} />;
  } else if (route === 'posts') {
    page = <PostsPage api={api} />;
  } else if (route === 'ai') {
    page = <AiPage api={api} mock={mockMode} />;
  } else if (route === 'costs') {
    page = <CostsPage api={api} />;
  } else if (route === 'settings') {
    page = <SettingsPage api={api} preferences={preferences} platform={platform} />;
  } else if (route === LOGS_ROUTE.id) {
    page = <LogsPage api={api} />;
  } else {
    page = <PlaceholderPage id={route as PlaceholderRouteId} />;
  }

  return (
    <div className="vm-app">
      <Sidebar
        current={route}
        showLogTab={showLogTab}
        devPages={devPages}
        preferences={preferences}
        appVersion={appVersion}
      />
      <div className="vm-workspace">
        <div className="vm-titlebar vm-drag" aria-hidden="true" />
        {mockMode && (
          <div className="vm-mock-banner" role="status">
            {t('ai.mock')}
          </div>
        )}
        <main className="vm-main" key={route}>
          {page}
        </main>
      </div>
      <NoticeToasts />
      <TaskCenter onErrorAction={onErrorAction} />
    </div>
  );
}
