import type { Project, Asset } from './schema';
import type { TextStyle } from '../textStyles';
import type { AiError } from '../ai';
import { pronunciationDictionary, type PronunciationDictionary } from '../speech/pronunciation';
import { speechSpan } from '../speech/normalize';
import { z } from 'zod';
import {
  assetRequest,
  draftDetails,
  draftScene,
  scriptBrief,
  type SceneComplexity,
  type ScriptBrief,
} from './scriptDraft';
import type { VideoFormat } from './formats';

export const editableScene = z.object({
  id: z.string().min(1).max(120),
  title: z.string().trim().min(1).max(300),
  narration: z.string().trim().min(1).max(800),
  onScreen: z.string().trim().max(300),
  claims: draftScene.shape.claims,
});
export const sceneEdits = z.array(editableScene).min(1).max(200);
export type EditableScene = z.infer<typeof editableScene>;
export type SceneEdit = EditableScene & {
  issues: string[];
  seconds: number;
  voiceReady: boolean;
  voiceRecorded?: boolean;
  assets:
    | Pick<
        z.infer<typeof draftDetails>,
        'requests' | 'matches' | 'template' | 'director' | 'directorReport'
      >
    | undefined;
};
export const voiceChoice = z.object({
  provider: z.string().min(1).max(120),
  model: z.string().trim().min(1).max(160),
  voice: z.string().trim().min(1).max(160),
  language: z.string().regex(/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/),
});
export type VoiceChoice = z.infer<typeof voiceChoice>;
export const scriptRevision = z.object({
  id: z.string().uuid(),
  date: z.string(),
  scenes: z
    .array(editableScene.extend({ draft: draftDetails.optional() }))
    .min(1)
    .max(200),
});
export const sceneVoice = z.object({
  sceneId: z.string().max(120),
  signature: z.string().regex(/^[a-f0-9]{64}$/),
  file: z.string().regex(/^assets\/voice-[a-f0-9]{64}\.(wav|mp3)$/),
  durationMs: z.number().int().positive().optional(),
  recorded: z.boolean().optional(),
  normalization: z
    .object({ original: z.string(), spoken: z.string(), spans: z.array(speechSpan) })
    .optional(),
  words: z
    .array(
      z.object({
        text: z.string(),
        startMs: z.number().nonnegative(),
        endMs: z.number().nonnegative(),
      }),
    )
    .optional(),
});
const revision = z.string().uuid().optional();
const approvedUsd = z.number().finite().nonnegative();
export const editorCommand = z.discriminatedUnion('action', [
  z.object({ action: z.literal('open') }),
  z.object({ action: z.literal('sceneAudio'), sceneId: z.string().min(1).max(120) }),
  z.object({ action: z.literal('cutOpen') }),
  z.object({
    action: z.literal('cutAsset'),
    updatedAt: z.string(),
    id: z.number().int().positive(),
  }),
  z.object({
    action: z.literal('cutSave'),
    revision,
    updatedAt: z.string(),
    timeline: z.unknown(),
    format: z.enum(['9:16', '16:9', '1:1', '4:5']),
  }),
  scriptBrief
    .pick({ format: true, auto: true, complexity: true })
    .extend({ action: z.literal('production'), revision }),
  z.object({ action: z.literal('pronunciation'), revision, entries: pronunciationDictionary }),
  z.object({ action: z.literal('save'), revision, scenes: sceneEdits }),
  z.object({ action: z.literal('restore'), revision, version: z.string().uuid() }),
  z.object({ action: z.literal('approve'), revision }),
  z.object({
    action: z.literal('rewriteQuote'),
    revision,
    scene: z.string().max(120).optional(),
    note: z.string().trim().max(800),
  }),
  z.object({
    action: z.literal('rewrite'),
    revision,
    scene: z.string().max(120).optional(),
    note: z.string().trim().max(800),
    approvedUsd,
  }),
  z.object({
    action: z.literal('voiceQuote'),
    revision,
    voice: voiceChoice,
    sample: z.string().trim().min(1).max(300).optional(),
  }),
  z.object({ action: z.literal('voice'), revision, voice: voiceChoice, approvedUsd }),
  z.object({ action: z.literal('recording'), revision, sceneId: z.string().max(120) }),
  z.object({
    action: z.literal('preview'),
    revision,
    voice: voiceChoice,
    sample: z.string().trim().min(1).max(300),
    approvedUsd,
  }),
  z.object({
    action: z.literal('sceneAsset'),
    revision,
    sceneId: z.string().min(1).max(120),
    op: z.enum(['replace', 'add', 'remove', 'update']),
    slot: z.number().int().min(0).max(30).optional(),
    libraryId: z.number().int().positive().optional(),
    request: assetRequest.optional(),
  }),
  z.object({
    action: z.literal('directorOptimize'),
    revision,
    sceneId: z.string().min(1).max(120).optional(),
  }),
]);
export type EditorCommand = z.infer<typeof editorCommand>;
export type ScriptProjectSummary = {
  file: string;
  title: string;
  date: string;
  format: VideoFormat;
  complexity: SceneComplexity;
  sceneCount: number;
  approved: boolean;
  voiceCount: number;
  demo: boolean;
  hasExport: boolean;
  /** Data URL thumbnail extracted from exported MP4 or primary local visual asset. */
  thumbnail?: string;
  /** Library asset IDs of the most representative scene visuals, used for the project cover. */
  coverAssetIds?: number[];
};
export type EditorState = {
  output?: string;
  format: VideoFormat;
  brief?: ScriptBrief;
  timeline?: { track: string; start: number; duration: number }[];
  fps?: number;
  revision?: string;
  approved: boolean;
  pronunciation: PronunciationDictionary;
  globalPronunciation: PronunciationDictionary;
  voiceChoice?: VoiceChoice;
  title: string;
  language: 'vi' | 'en';
  scenes: SceneEdit[];
  sources: { id: string; title: string }[];
  versions: z.infer<typeof scriptRevision>[];
};
export type EditorResult =
  | {
      kind: 'project';
      project: EditorState;
      generated?: number;
      voiceError?: AiError;
      usedVoice?: VoiceChoice;
      fallbackFrom?: string;
    }
  | { kind: 'quote'; usd: number; characters?: number }
  | { kind: 'audio'; data: string; usedVoice?: VoiceChoice; fallbackFrom?: string }
  | { kind: 'cut'; document: Project; base: string }
  | { kind: 'asset'; asset?: Asset; style?: TextStyle; updatedAt: string };
const VI_DIACRITIC = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
export function estimateSceneSeconds(text: string, language?: 'vi' | 'en') {
  const words = text.trim().match(/\S+/g)?.length ?? 0;
  const rate = language === 'vi' || (!language && VI_DIACRITIC.test(text)) ? 2.2 : 2.6;
  return Math.max(1, Math.ceil(words / rate));
}

export type VoiceProgress = {
  sceneId: string;
  phase: 'queued' | 'synthesis' | 'download' | 'alignment' | 'done' | 'error' | 'skipped';
  fraction?: number;
};
