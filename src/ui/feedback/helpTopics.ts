import type { ParseKeys } from 'i18next';
import { vi } from '../i18n/locales/vi';

/** Help topics for the (?) buttons. Steps come from the translation files (3–5 per topic). */
export type HelpTopicId = keyof typeof vi.help.topics;

export const HELP_TOPIC_IDS = Object.keys(vi.help.topics) as HelpTopicId[];

export const MIN_HELP_STEPS = 3;
export const MAX_HELP_STEPS = 5;

export function helpStepKeys(topic: HelpTopicId): ParseKeys[] {
  return Object.keys(vi.help.topics[topic].steps).map(
    (step) => `help.topics.${topic}.steps.${step}` as ParseKeys,
  );
}

export const helpTitleKey = (topic: HelpTopicId) => `help.topics.${topic}.title` as const;
