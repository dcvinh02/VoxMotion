import { AppError, type ErrorKind } from '@core/errors';
import type { TaskContext } from '@core/tasks';
import { text, type TextRef } from '../feedback/types';
import { DEV_ONLY_MARKER } from './marker';

/** Development-only: fake work for the UI gallery. Never shipped (see DEV_ONLY_MARKER). */
export const SIMULATION = DEV_ONLY_MARKER;

const STEPS: TextRef[] = [
  text('gallery.samples.taskStepPrepare'),
  text('gallery.samples.taskStepRender'),
  text('gallery.samples.taskStepEncode'),
];

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new AppError('cancelled', 'Simulation cancelled'));
    });
  });

export interface SimulationOptions {
  durationMs?: number;
  /** false = progress cannot be measured (paper animation). */
  measured?: boolean;
  /** Fail at 60 % with an error of this kind. */
  failWith?: ErrorKind;
}

export function simulateWork({
  durationMs = 8000,
  measured = true,
  failWith,
}: SimulationOptions = {}) {
  return async (ctx: TaskContext<TextRef>) => {
    const ticks = Math.max(1, Math.round(durationMs / 100));
    for (let i = 1; i <= ticks; i++) {
      await sleep(100, ctx.signal);
      const progress = i / ticks;
      ctx.report({
        progress: measured ? progress : null,
        step: STEPS[Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length))] ?? null,
      });
      if (failWith && progress >= 0.6) {
        throw new AppError(
          failWith,
          `Simulated ${failWith} failure at ${Math.round(progress * 100)}%`,
        );
      }
    }
  };
}

/** A sample technical error for each kind, for the error catalog. */
export function sampleError(kind: ErrorKind): Error {
  return new AppError(
    kind,
    `Sample technical message for "${kind}" (code: SAMPLE_${kind.toUpperCase()})`,
  );
}
