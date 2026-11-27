import {
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { TaskManager, type TaskHandle, type TaskOptions, type TaskSnapshot } from '@core/tasks';
import type { TextRef } from './types';

export type UiTaskManager = TaskManager<TextRef>;
export type UiTask = TaskSnapshot<TextRef>;

const TaskContext = createContext<UiTaskManager | null>(null);

export function TaskProvider({
  manager,
  children,
}: {
  manager?: UiTaskManager;
  children: ReactNode;
}) {
  const [own] = useState(() => manager ?? new TaskManager<TextRef>());
  return <TaskContext.Provider value={manager ?? own}>{children}</TaskContext.Provider>;
}

export function useTaskManager(): UiTaskManager {
  const manager = useContext(TaskContext);
  if (!manager) throw new Error('useTaskManager must be used inside TaskProvider');
  return manager;
}

export function useTasks(): readonly UiTask[] {
  const manager = useTaskManager();
  return useSyncExternalStore(
    (cb) => manager.subscribe(cb),
    () => manager.list(),
  );
}

export function useTask(id: string | null | undefined): UiTask | undefined {
  return useTasks().find((task) => task.id === id);
}

/**
 * The one way to run anything that may take more than 0.5 s. It gives the user progress,
 * step, time left and Cancel automatically. Do not build your own loading states.
 */
export function useRunTask(): <T>(options: TaskOptions<T, TextRef>) => TaskHandle<T> {
  const manager = useTaskManager();
  return useCallback((options) => manager.start(options), [manager]);
}
