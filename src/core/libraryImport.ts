import { z } from 'zod';
import { assetInput } from './library';

export const importEdit = assetInput.pick({
  kind: true,
  categoryId: true,
  name: true,
  labels: true,
  license: true,
  source: true,
});
export const importDecision = z.discriminatedUnion('action', [
  z.object({ id: z.uuid(), action: z.enum(['approve', 'keep']), edit: importEdit }),
  z.object({ id: z.uuid(), action: z.literal('skip'), edit: z.unknown().optional() }),
]);
export type ImportEdit = z.output<typeof importEdit>;
export type ImportDecision = z.output<typeof importDecision>;
export type ImportItem = {
  id: string;
  original: string;
  ext: string;
  batch: string;
  hash: string;
  duplicate?: string;
  confidence: number;
  edit: ImportEdit;
  analysis?: z.output<typeof assetInput>['analysis'];
  audio?: z.output<typeof assetInput>['audio'];
  parts?: z.output<typeof assetInput>['parts'];
};
export type ImportIssue = { path: string; reason: 'unsupported' | 'invalid' | 'limit' };
export type ImportResult = { count: number; issues: ImportIssue[]; assetIds?: readonly number[] };
export type ImportProgress = { done: number; total?: number };
export const categoryRoot = (kind: ImportEdit['kind']) =>
  (
    ({
      image: 'images',
      svg: 'images',
      map: 'maps',
      font: 'fonts',
      'text-style': 'text-styles',
    }) as Partial<Record<ImportEdit['kind'], string>>
  )[kind] ?? kind;

export type ImportRequest =
  | { type: 'files' | 'folder' | 'package-in' | 'package-out' | 'models' }
  | { type: 'approve'; decisions: ImportDecision[] };

export const IMPORT_AUDIO_KINDS = ['music', 'sfx', 'ambience', 'voice'] as const;
export const isImportAudio = (
  kind: ImportEdit['kind'],
): kind is (typeof IMPORT_AUDIO_KINDS)[number] =>
  IMPORT_AUDIO_KINDS.some((audio) => audio === kind);

export type RecognitionOptions = { removeBackground?: boolean; mockAi?: boolean };
