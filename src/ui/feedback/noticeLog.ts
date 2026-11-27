import type { LogInput } from '@logging/events';
import type { NoticeContent } from './types';

/** Log event recorded whenever a notice is shown (technical text, not shown in the interface). */
export function noticeEvent(content: NoticeContent): LogInput {
  return {
    level: content.level === 'error' ? 'error' : content.level === 'warning' ? 'warn' : 'info',
    category: 'system',
    message: `notice: ${content.title}`,
    data: { level: content.level, reason: content.reason, details: content.details },
  };
}
