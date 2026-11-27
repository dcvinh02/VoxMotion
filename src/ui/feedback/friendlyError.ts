import type { TFunction } from 'i18next';
import { ERROR_SPECS, classifyError, type ErrorActionId, type ErrorKind } from '@core/errors';
import type { NoticeAction, NoticeContent } from './types';

export interface FriendlyError extends NoticeContent {
  kind: ErrorKind;
  actions: readonly [
    NoticeAction & { id: ErrorActionId },
    ...(NoticeAction & { id: ErrorActionId })[],
  ];
}

export interface FriendlyErrorOptions {
  /** Replace the generic title/impact with wording for this exact situation. */
  title?: string;
  impact?: string;
  /** Click handlers for the suggested actions. */
  onAction?: (id: ErrorActionId) => void;
}

/** Turns any technical error into a message a non-technical user can act on (vi/en). */
export function toFriendlyError(
  error: unknown,
  t: TFunction,
  options: FriendlyErrorOptions = {},
): FriendlyError {
  const { kind, details } = classifyError(error);
  const spec = ERROR_SPECS[kind];
  const action = (id: ErrorActionId, primary: boolean) => ({
    id,
    label: t(`errors.actions.${id}`),
    primary,
    ...(options.onAction ? { onClick: () => options.onAction?.(id) } : {}),
  });
  const [first, ...rest] = spec.actions;
  return {
    kind,
    level: spec.level,
    title: options.title ?? t(`errors.${kind}.title`),
    reason: t(`errors.${kind}.reason`),
    impact: options.impact ?? t(`errors.${kind}.impact`),
    actions: [action(first, true), ...rest.map((id) => action(id, false))],
    details,
  };
}
