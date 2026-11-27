import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import type { Language } from '@core/locale';
import { FeedbackProviders } from '../feedback/FeedbackProviders';
import type { AppServices } from '../feedback/services';
import type { UiTaskManager } from '../feedback/TaskContext';
import { createI18n } from '../i18n';

export interface RenderOptions {
  services?: AppServices;
  taskManager?: UiTaskManager;
}

/** Renders a component with translations, notices and tasks, the way the app does. */
export function renderWithI18n(
  ui: ReactElement,
  language: Language = 'vi',
  options: RenderOptions = {},
): RenderResult & { i18n: ReturnType<typeof createI18n> } {
  const i18n = createI18n(language);
  const wrap = (node: ReactNode) => (
    <I18nextProvider i18n={i18n}>
      <FeedbackProviders services={options.services} taskManager={options.taskManager}>
        {node}
      </FeedbackProviders>
    </I18nextProvider>
  );
  const result = render(wrap(ui));
  return { ...result, rerender: (next: ReactNode) => result.rerender(wrap(next)), i18n };
}
