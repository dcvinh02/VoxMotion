import { describe, expect, it } from 'vitest';
import type { NoticeContent } from './types';

/**
 * Compile-time checks: `npm run typecheck` fails if a notice can be built without a title,
 * reason, impact or at least one action. Each @ts-expect-error must stay an error.
 */
const action = { id: 'ok', label: 'OK' };

// @ts-expect-error missing title
const noTitle: NoticeContent = { level: 'info', reason: 'r', impact: 'i', actions: [action] };
// @ts-expect-error missing reason (why)
const noReason: NoticeContent = { level: 'info', title: 't', impact: 'i', actions: [action] };
// @ts-expect-error missing impact
const noImpact: NoticeContent = { level: 'info', title: 't', reason: 'r', actions: [action] };
// @ts-expect-error missing actions
const noActions: NoticeContent = { level: 'info', title: 't', reason: 'r', impact: 'i' };
const emptyActions: NoticeContent = {
  level: 'info',
  title: 't',
  reason: 'r',
  impact: 'i',
  // @ts-expect-error actions must not be empty
  actions: [],
};
const badLevel: NoticeContent = {
  // @ts-expect-error unknown level
  level: 'fatal',
  title: 't',
  reason: 'r',
  impact: 'i',
  actions: [action],
};

const complete: NoticeContent = {
  level: 'warning',
  title: 't',
  reason: 'r',
  impact: 'i',
  actions: [action],
};

describe('NoticeContent type', () => {
  it('accepts a complete notice', () => {
    expect([noTitle, noReason, noImpact, noActions, emptyActions, badLevel, complete]).toHaveLength(
      7,
    );
  });
});
