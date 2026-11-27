import { StrictMode, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@ui/app/App';
import type { DevPage } from '@ui/app/routes';
import { createI18n } from '@ui/i18n';
import { installTokens } from '@ui/tokens/css';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@fontsource/be-vietnam-pro/800.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@ui/styles/global.css';

// Development-only pages. `import.meta.env.DEV` is false in release builds, so the bundler
// drops this code completely (checked by scripts/check-release-bundle.mjs).
const devPages: DevPage[] = import.meta.env.DEV
  ? [{ id: 'gallery', icon: 'layers', Component: lazy(() => import('@ui/dev/GalleryPage')) }]
  : [];

async function start(): Promise<void> {
  installTokens();
  const api = window.voxmotion;
  const bootstrap = await api.getBootstrap();
  document.documentElement.classList.add(`vm-platform-${bootstrap.platform}`);
  const i18n = createI18n(bootstrap.settings.language ?? bootstrap.systemLanguage);
  const root = document.getElementById('root');
  if (!root) return;
  createRoot(root).render(
    <StrictMode>
      <App api={api} bootstrap={bootstrap} i18n={i18n} devPages={devPages} />
    </StrictMode>,
  );
}

void start();
