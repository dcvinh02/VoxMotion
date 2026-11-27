import { useEffect, useRef } from 'react';
import { classifyError } from '@core/errors';
import type { LogInput } from '@logging/events';
import { useTaskManager, type UiTask } from '../feedback/TaskContext';

const INTERACTIVE =
  'button, a[href], [role="radio"], [role="switch"], [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="checkbox"], summary, tr[tabindex]';

/** A short, safe name for what was clicked. Never reads input values. */
function describe(el: Element): Record<string, string> {
  // Table rows hold data (e.g. other log lines), not a control name: record only that a row was opened.
  if (el.tagName === 'TR') return { target: 'row', element: 'tr' };
  const label =
    el.getAttribute('aria-label') ??
    el.getAttribute('title') ??
    (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const info: Record<string, string> = {
    target: label.slice(0, 80),
    element: el.tagName.toLowerCase(),
  };
  const role = el.getAttribute('role');
  if (role) info.role = role;
  const testId = el.getAttribute('data-testid');
  if (testId) info.id = testId;
  return info;
}

/**
 * Records every user action (SPEC 9): clicks on controls, page changes and keyboard shortcuts,
 * plus background task results and unexpected errors in the interface.
 */
export function useActivityLog(log: (event: LogInput) => void): void {
  const manager = useTaskManager();
  const seen = useRef(new Map<string, UiTask['status']>());

  useEffect(() => {
    const route = () => window.location.hash.replace(/^#\/?/, '') || 'home';
    const onClick = (event: MouseEvent) => {
      const el = event.target instanceof Element ? event.target.closest(INTERACTIVE) : null;
      if (!el) return;
      log({ category: 'action', message: 'click', data: { ...describe(el), page: route() } });
    };
    const onHash = () => log({ category: 'action', message: 'open page', data: { page: route() } });
    const onError = (event: ErrorEvent) =>
      log({
        level: 'error',
        category: 'system',
        message: 'interface error',
        data: classifyError(event.error ?? event.message),
      });
    const onRejection = (event: PromiseRejectionEvent) =>
      log({
        level: 'error',
        category: 'system',
        message: 'interface error',
        data: classifyError(event.reason),
      });

    document.addEventListener('click', onClick, true);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [log]);

  useEffect(() => {
    const known = seen.current;
    return manager.subscribe(() => {
      for (const task of manager.list()) {
        const before = known.get(task.id);
        if (before === task.status) continue;
        known.set(task.id, task.status);
        const base = {
          category: task.category,
          data: { task: task.title.key, background: task.background },
        };
        if (task.status === 'running') {
          log({ ...base, level: 'debug', message: 'task started' });
        } else {
          const failed = task.status === 'failed';
          log({
            ...base,
            level: failed ? 'error' : 'info',
            message: `task ${task.status}`,
            durationMs: (task.endedAt ?? Date.now()) - task.startedAt,
            data: failed ? { ...base.data, error: classifyError(task.error) } : base.data,
          });
        }
      }
    });
  }, [manager, log]);
}

/** True for Ctrl+Shift+L (Windows/Linux) or Cmd+Shift+L (macOS). */
export function isLogShortcut(event: KeyboardEvent, mac: boolean): boolean {
  return (
    event.shiftKey &&
    event.key.toLowerCase() === 'l' &&
    (mac ? event.metaKey : event.ctrlKey) &&
    !event.altKey
  );
}

/** Log event for the Logs tab shortcut. */
export const shortcutEvent = (show: boolean): LogInput => ({
  category: 'action',
  message: 'shortcut',
  data: { keys: 'mod+shift+l', show },
});
