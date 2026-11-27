import type { ParseKeys, TFunction } from 'i18next';
import type { NoticeLevel, NonEmpty } from '@core/errors';

export interface NoticeAction {
  id: string;
  label: string;
  /** Recommended action; drawn as the main button. */
  primary?: boolean;
  onClick?: () => void;
}

/**
 * The notification standard (SPEC 9): a clear title, why it happened, what it means for the
 * user, and at least one action. All four are required, so a missing part is a type error.
 */
export interface NoticeContent {
  level: NoticeLevel;
  title: string;
  reason: string;
  impact: string;
  actions: NonEmpty<NoticeAction>;
  /** Technical details, shown collapsed with a Copy button. */
  details?: string;
}

/** A translatable label: stored as a key so it follows language changes. */
export interface TextRef {
  key: ParseKeys;
  values?: Record<string, string | number>;
}

export const text = (key: ParseKeys, values?: TextRef['values']): TextRef =>
  values ? { key, values } : { key };

/**
 * Translates a key chosen at run time (a TextRef or a help step). Keys are still checked when the
 * TextRef is created; this only relaxes the interpolation typing, which cannot follow a key union.
 */
export function translate(t: TFunction, key: ParseKeys, values?: TextRef['values']): string {
  const loose = t as unknown as (key: string, values?: Record<string, unknown>) => string;
  return loose(key, values);
}
