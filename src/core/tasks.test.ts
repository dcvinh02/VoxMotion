import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from './errors';
import { TaskManager, VISIBLE_AFTER_MS, type TaskContext } from './tasks';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const manager = () => new TaskManager<string>({ now: () => Date.now() });

/** A simulated task: `steps` ticks of `tickMs`, reporting progress each tick. */
function simulated(steps: number, tickMs: number) {
  return async (ctx: TaskContext<string>) => {
    for (let i = 1; i <= steps; i++) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, tickMs);
        ctx.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        });
      });
      ctx.report({ progress: i / steps, step: `step-${i}` });
    }
    return 'done';
  };
}

describe('TaskManager', () => {
  it('reports progress, step and time left, then succeeds', async () => {
    const tasks = manager();
    const handle = tasks.start({ title: 'render', run: simulated(10, 200) });
    await vi.advanceTimersByTimeAsync(1000);
    const snap = tasks.get(handle.id)!;
    expect(snap.progress).toBeCloseTo(0.5);
    expect(snap.step).toBe('step-5');
    expect(snap.etaMs).toBeCloseTo(1000, -1);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(handle.result).resolves.toBe('done');
    expect(tasks.get(handle.id)).toMatchObject({ status: 'succeeded', progress: 1, etaMs: 0 });
  });

  it('only becomes visible after 0.5 s', async () => {
    const tasks = manager();
    const quick = tasks.start({ title: 'quick', run: simulated(1, 100) });
    const slow = tasks.start({ title: 'slow', run: simulated(4, 400) });
    await vi.advanceTimersByTimeAsync(VISIBLE_AFTER_MS - 1);
    expect(tasks.get(slow.id)?.visible).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(tasks.get(slow.id)?.visible).toBe(true);
    expect(tasks.get(quick.id)).toMatchObject({ status: 'succeeded', visible: false });
  });

  it('can be cancelled', async () => {
    const tasks = manager();
    const handle = tasks.start({ title: 'export', run: simulated(10, 200), background: true });
    await vi.advanceTimersByTimeAsync(600);
    expect(tasks.get(handle.id)?.progress).toBeCloseTo(0.3);
    handle.cancel();
    expect(tasks.get(handle.id)?.status).toBe('cancelled');
    await expect(handle.result).rejects.toBeInstanceOf(AppError);
    await vi.advanceTimersByTimeAsync(5000);
    expect(tasks.get(handle.id)).toMatchObject({ status: 'cancelled', progress: 0.3 });
  });

  it('keeps failures visible with their error, and can retry', async () => {
    const tasks = manager();
    let attempts = 0;
    const handle = tasks.start({
      title: 'voice',
      run: async () => {
        attempts++;
        if (attempts === 1) throw new Error('boom');
        return 'ok';
      },
    });
    await expect(handle.result).rejects.toThrow('boom');
    expect(tasks.get(handle.id)).toMatchObject({ status: 'failed', visible: true });
    const again = tasks.retry(handle.id)!;
    await expect(again.result).resolves.toBe('ok');
    expect(tasks.get(handle.id)).toBeUndefined();
  });

  it('notifies subscribers with a stable list', async () => {
    const tasks = manager();
    const listener = vi.fn();
    tasks.subscribe(listener);
    const before = tasks.list();
    expect(tasks.list()).toBe(before);
    tasks.start({ title: 'x', run: simulated(1, 100) });
    expect(listener).toHaveBeenCalled();
    expect(tasks.list()).not.toBe(before);
    await vi.advanceTimersByTimeAsync(200);
    tasks.clearFinished();
    expect(tasks.list()).toHaveLength(0);
  });

  it('shows the paper animation (null progress) until progress is reported', () => {
    const tasks = manager();
    const handle = tasks.start({ title: 'x', run: () => new Promise(() => {}) });
    expect(tasks.get(handle.id)?.progress).toBeNull();
    expect(tasks.get(handle.id)?.etaMs).toBeNull();
  });
});
