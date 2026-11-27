import type { ReactNode } from 'react';
import { NoticesProvider } from './NoticeCenter';
import { AppServicesProvider, type AppServices } from './services';
import { TaskProvider, type UiTaskManager } from './TaskContext';

/** Notices, tasks and platform services, in one wrapper. */
export function FeedbackProviders({
  services,
  taskManager,
  children,
}: {
  services?: AppServices;
  taskManager?: UiTaskManager;
  children: ReactNode;
}) {
  const content = (
    <NoticesProvider>
      <TaskProvider manager={taskManager}>{children}</TaskProvider>
    </NoticesProvider>
  );
  return services ? <AppServicesProvider value={services}>{content}</AppServicesProvider> : content;
}
