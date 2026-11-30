import { z } from 'zod';
import { scriptBrief } from './scriptDraft';
import { voiceChoice } from './scriptEditor';
import type { AiError } from '../ai';

export const batchInput = z.object({
  topics: z.array(scriptBrief.shape.topic).min(1).max(1000),
  common: scriptBrief.omit({ topic: true, auto: true }),
  autoVoice: z
    .object({ choice: voiceChoice, maxUsdPerVideo: z.number().nonnegative().max(10000) })
    .optional(),
});
export const batchCommand = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list') }),
  z.object({ action: z.literal('import') }),
  z.object({ action: z.literal('resume') }),
  z.object({ action: z.literal('quote'), input: batchInput }),
  z.object({
    action: z.literal('start'),
    input: batchInput,
    approvedUsd: z.number().nonnegative(),
  }),
]);
export type BatchInput = z.infer<typeof batchInput>;
export type BatchCommand = z.infer<typeof batchCommand>;
export type BatchQuote = {
  scriptUsd: number;
  voiceUsd: number;
  totalUsd: number;
  remainingUsd: number;
  withinBudget: boolean;
};
export type BatchItem = {
  id: string;
  topic: string;
  status: 'queued' | 'running' | 'review' | 'voiceReady' | 'failed' | 'budget';
  scriptUsd: number;
  actualUsd: number;
  file?: string;
  error?: AiError;
};
export type BatchState = {
  input: BatchInput;
  createdAt: string;
  scriptLimits: number[];
  items: BatchItem[];
};
export type BatchReply =
  | { kind: 'state'; batch: BatchState | null }
  | { kind: 'quote'; quote: BatchQuote }
  | { kind: 'topics'; topics: string[] | null };
