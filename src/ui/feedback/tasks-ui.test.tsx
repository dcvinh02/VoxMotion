// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { AppError } from '@core/errors';
import { TaskManager, type TaskContext } from '@core/tasks';
import { renderWithI18n } from '../__tests__/render';
import { TaskCenter } from './TaskCenter';
import { useTask } from './TaskContext';
import { TaskProgress } from './TaskProgress';
import { text, type TextRef } from './types';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Simulated task: 10 ticks of 1 s, reporting progress and a step. Fails at `failAt` if set. */
function simulated(failAt?: number) {
  return async (ctx: TaskContext<TextRef>) => {
    for (let i = 1; i <= 10; i++) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 1000);
        ctx.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new AppError('cancelled', 'aborted'));
        });
      });
      if (failAt === i)
        throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
      ctx.report({ progress: i / 10, step: text('gallery.samples.taskStepRender') });
    }
  };
}

function Foreground({ id }: { id: string }) {
  const task = useTask(id);
  return task ? <TaskProgress task={task} /> : null;
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('waiting system with a simulated task', () => {
  it('shows the right percentage, step and time left, and can be cancelled', async () => {
    const manager = new TaskManager<TextRef>();
    const handle = manager.start({ title: text('gallery.samples.taskTitle'), run: simulated() });
    renderWithI18n(<Foreground id={handle.id} />, 'en', { taskManager: manager });

    expect(screen.getByTestId('paper-loader')).toBeTruthy();
    await advance(4000);
    expect(screen.getByTestId('task-percent').textContent).toBe('40%');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
    expect(screen.getByTestId('task-step').textContent).toBe('Drawing frames');
    expect(screen.getByTestId('task-eta').textContent).toBe('About 6 seconds left');

    await advance(3000);
    expect(screen.getByTestId('task-percent').textContent).toBe('70%');

    fireEvent.click(screen.getByTestId('task-cancel'));
    expect(screen.getByTestId('task').getAttribute('data-status')).toBe('cancelled');
    expect(screen.getByTestId('task-step').textContent).toBe('Cancelled');
    await expect(handle.result).rejects.toBeInstanceOf(AppError);
    await advance(5000);
    expect(screen.queryByTestId('task-percent')).toBeNull();
  });

  it('task center lists background tasks only after 0.5 s', async () => {
    const manager = new TaskManager<TextRef>();
    renderWithI18n(<TaskCenter />, 'vi', { taskManager: manager });
    act(() => {
      manager.start({
        title: text('gallery.samples.taskBackgroundTitle'),
        run: simulated(),
        background: true,
      });
      manager.start({ title: text('gallery.samples.taskTitle'), run: simulated() });
    });
    expect(screen.queryByTestId('task-center')).toBeNull();
    await advance(499);
    expect(screen.queryByTestId('task-center')).toBeNull();
    await advance(1);
    const center = screen.getByTestId('task-center');
    expect(within(center).getAllByTestId('task')).toHaveLength(1);
    expect(within(center).getByText('Xuất video thử')).toBeTruthy();
    expect(within(center).getByTestId('task-center-toggle').textContent).toContain('Đang chạy: 1');

    await advance(2500);
    // 0.5 s + 2.5 s = 3 ticks of the simulated task.
    expect(within(center).getByTestId('task-percent').textContent).toBe('30%');
    fireEvent.click(within(center).getByTestId('task-cancel'));
    expect(within(center).getByTestId('task').getAttribute('data-status')).toBe('cancelled');
    expect(within(center).getByTestId('task-center-toggle').textContent).toContain(
      'Không có việc nào đang chạy',
    );
  });

  it('a failed task explains the problem with all four parts and can be retried', async () => {
    const manager = new TaskManager<TextRef>();
    renderWithI18n(<TaskCenter />, 'en', { taskManager: manager });
    act(() => {
      manager.start({
        title: text('gallery.samples.taskFailingTitle'),
        run: simulated(3),
        background: true,
      });
    });
    await advance(3000);
    const center = screen.getByTestId('task-center');
    const alert = within(center).getByRole('alert');
    expect(within(alert).getByRole('heading', { name: 'The disk is full' })).toBeTruthy();
    expect(
      within(alert).getByText('There is not enough free space to save the file.'),
    ).toBeTruthy();
    expect(
      within(alert).getByText('New files were not saved. Existing data is not affected.'),
    ).toBeTruthy();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(manager.list()).toHaveLength(1);
    expect(manager.list()[0]?.status).toBe('running');
  });
});

describe('task center housekeeping', () => {
  it('removes finished tasks after a few seconds but keeps failures', async () => {
    const manager = new TaskManager<TextRef>();
    renderWithI18n(<TaskCenter />, 'en', { taskManager: manager });
    act(() => {
      manager.start({
        title: text('gallery.samples.taskBackgroundTitle'),
        run: simulated(),
        background: true,
      });
      manager.start({
        title: text('gallery.samples.taskFailingTitle'),
        run: simulated(2),
        background: true,
      });
    });
    await advance(10_000);
    expect(
      manager
        .list()
        .map((t) => t.status)
        .sort(),
    ).toEqual(['failed', 'succeeded']);
    await advance(6000);
    expect(manager.list().map((t) => t.status)).toEqual(['failed']);
    expect(screen.getByTestId('task-center')).toBeTruthy();
  });
});
