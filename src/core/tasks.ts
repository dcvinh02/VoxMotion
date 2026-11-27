import type { LogCategory } from '@logging/events';
import { AppError } from './errors';

/**
 * Shared waiting system. Every operation that can take longer than 0.5 s runs through a
 * TaskManager so the user always sees progress, the current step, time left and a Cancel button.
 * `L` is the label type (the interface uses translation keys so labels follow the language).
 */

/** Tasks that finish faster than this are never shown. */
export const VISIBLE_AFTER_MS = 500;
/** Time left is only estimated after this much work, so the first guess is not wild. */
const ETA_AFTER_MS = 1000;

export type TaskStatus = 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface TaskSnapshot<L> {
  id: string;
  title: L;
  step: L | null;
  /** 0–1, or null when progress cannot be measured (show the paper animation instead). */
  progress: number | null;
  status: TaskStatus;
  /** Background tasks are listed in the task center; foreground ones are shown where they started. */
  background: boolean;
  category: LogCategory;
  /** Becomes true once the task has run for VISIBLE_AFTER_MS, or when it fails. */
  visible: boolean;
  startedAt: number;
  endedAt: number | null;
  /** Estimated milliseconds left, or null when unknown. */
  etaMs: number | null;
  error: unknown;
}

export interface TaskReport<L> {
  progress?: number | null;
  step?: L | null;
}

export interface TaskContext<L> {
  /** Aborted when the user presses Cancel. Pass it to fetch() and other cancellable work. */
  signal: AbortSignal;
  report(update: TaskReport<L>): void;
  /** Throws if the task was cancelled; call between steps of long loops. */
  throwIfCancelled(): void;
}

export interface TaskOptions<T, L> {
  title: L;
  run: (ctx: TaskContext<L>) => Promise<T>;
  background?: boolean;
  /** Initial step label. */
  step?: L;
  /** Which kind of log event this task produces (default: system). */
  category?: LogCategory;
}

export interface TaskHandle<T> {
  id: string;
  /** Resolves with the result; rejects with the error, or AppError('cancelled'). */
  result: Promise<T>;
  cancel(): void;
}

type Listener = () => void;

interface Entry<L> {
  snapshot: TaskSnapshot<L>;
  controller: AbortController;
  options: TaskOptions<unknown, L>;
  timer: ReturnType<typeof setTimeout> | undefined;
}

export interface TaskManagerOptions {
  now?: () => number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export class TaskManager<L> {
  private readonly entries = new Map<string, Entry<L>>();
  private readonly listeners = new Set<Listener>();
  private readonly now: () => number;
  private counter = 0;
  private cache: readonly TaskSnapshot<L>[] = [];

  constructor(options: TaskManagerOptions = {}) {
    this.now = options.now ?? (() => Date.now());
  }

  start<T>(options: TaskOptions<T, L>): TaskHandle<T> {
    const id = `task-${++this.counter}`;
    const controller = new AbortController();
    const entry: Entry<L> = {
      controller,
      options: options as TaskOptions<unknown, L>,
      timer: undefined,
      snapshot: {
        id,
        title: options.title,
        step: options.step ?? null,
        progress: null,
        status: 'running',
        background: options.background ?? false,
        category: options.category ?? 'system',
        visible: false,
        startedAt: this.now(),
        endedAt: null,
        etaMs: null,
        error: undefined,
      },
    };
    this.entries.set(id, entry);
    entry.timer = setTimeout(() => this.update(id, { visible: true }, true), VISIBLE_AFTER_MS);
    this.emit();

    const ctx: TaskContext<L> = {
      signal: controller.signal,
      report: (update) => this.report(id, update),
      throwIfCancelled: () => {
        if (controller.signal.aborted) throw new AppError('cancelled', 'Task cancelled');
      },
    };

    const result = (async () => {
      try {
        const value = await options.run(ctx);
        if (controller.signal.aborted) throw new AppError('cancelled', 'Task cancelled');
        this.finish(id, { status: 'succeeded', progress: 1, etaMs: 0 });
        return value;
      } catch (error) {
        if (controller.signal.aborted) {
          this.finish(id, { status: 'cancelled' });
          throw new AppError('cancelled', 'Task cancelled', { cause: error });
        }
        this.finish(id, { status: 'failed', error, visible: true });
        throw error;
      }
    })();
    // Callers may ignore the result; never leave an unhandled rejection behind.
    result.catch(() => undefined);
    return { id, result, cancel: () => this.cancel(id) };
  }

  /** Runs a finished task again with the same options. */
  retry(id: string): TaskHandle<unknown> | undefined {
    const entry = this.entries.get(id);
    if (!entry || entry.snapshot.status === 'running') return undefined;
    this.dismiss(id);
    return this.start(entry.options);
  }

  cancel(id: string): void {
    const entry = this.entries.get(id);
    if (!entry || entry.snapshot.status !== 'running') return;
    entry.controller.abort();
    this.finish(id, { status: 'cancelled' });
  }

  /** Removes a finished task from the list. */
  dismiss(id: string): void {
    const entry = this.entries.get(id);
    if (!entry || entry.snapshot.status === 'running') return;
    clearTimeout(entry.timer);
    this.entries.delete(id);
    this.emit();
  }

  clearFinished(): void {
    for (const [id, entry] of this.entries) {
      if (entry.snapshot.status !== 'running' && entry.snapshot.status !== 'failed') {
        clearTimeout(entry.timer);
        this.entries.delete(id);
      }
    }
    this.emit();
  }

  get(id: string): TaskSnapshot<L> | undefined {
    return this.entries.get(id)?.snapshot;
  }

  /** Stable array (same reference until something changes), suitable for useSyncExternalStore. */
  list(): readonly TaskSnapshot<L>[] {
    return this.cache;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private report(id: string, update: TaskReport<L>): void {
    const entry = this.entries.get(id);
    if (!entry || entry.snapshot.status !== 'running') return;
    const patch: Partial<TaskSnapshot<L>> = {};
    if (update.step !== undefined) patch.step = update.step;
    if (update.progress !== undefined) {
      const progress = update.progress === null ? null : clamp01(update.progress);
      patch.progress = progress;
      const elapsed = this.now() - entry.snapshot.startedAt;
      patch.etaMs =
        progress !== null && progress > 0.01 && elapsed >= ETA_AFTER_MS
          ? Math.max(0, (elapsed * (1 - progress)) / progress)
          : null;
    }
    this.update(id, patch);
  }

  private finish(id: string, patch: Partial<TaskSnapshot<L>>): void {
    const entry = this.entries.get(id);
    if (!entry || entry.snapshot.status !== 'running') return;
    clearTimeout(entry.timer);
    this.update(id, { ...patch, endedAt: this.now() });
  }

  private update(id: string, patch: Partial<TaskSnapshot<L>>, onlyIfRunning = false): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    if (onlyIfRunning && entry.snapshot.status !== 'running') return;
    entry.snapshot = { ...entry.snapshot, ...patch };
    this.emit();
  }

  private emit(): void {
    this.cache = [...this.entries.values()].map((e) => e.snapshot);
    for (const listener of this.listeners) listener();
  }
}
