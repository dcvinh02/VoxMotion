import type { SocialPost } from './social';
import { brandChoice } from '../brand';
import type { Project, Asset } from './schema';
import type { TextStyle } from '../textStyles';
import type { AiError } from '../ai';
import { pronunciationDictionary, type PronunciationDictionary } from '../speech/pronunciation';
import { speechSpan } from '../speech/normalize';
import { z } from 'zod';
import { draftDetails, draftScene, scriptBrief, type ScriptBrief } from './scriptDraft';

export const editableScene = z.object({
  id: z.string().min(1).max(120),
  title: z.string().trim().min(1).max(300),
  narration: z.string().trim().min(1).max(800),
  onScreen: z.string().trim().max(300),
  claims: draftScene.shape.claims,
});
export const sceneEdits = z.array(editableScene).min(1).max(2400);
export type EditableScene = z.infer<typeof editableScene>;
export type SceneEdit = EditableScene & {
  issues: string[];
  seconds: number;
  voiceReady: boolean;
  voiceRecorded?: boolean;
  assets: Pick<z.infer<typeof draftDetails>, 'requests' | 'matches' | 'template'> | undefined;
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
    .max(2400),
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
  z.object({ action: z.literal('postQuote') }),
  z.object({ action: z.literal('postGenerate'), revision, approvedUsd }),
  z.object({ action: z.literal('brand'), brandId: brandChoice, revision }),
  z.object({ action: z.literal('cutOpen') }),
  z.object({
    action: z.literal('sceneAsset'),
    scene: z.string(),
    slot: z.number().int().nonnegative(),
    id: z.number().int().positive(),
    revision,
  }),
  z.object({
    action: z.literal('cutAsset'),
    updatedAt: z.string(),
    id: z.number().int().positive(),
  }),
  z.object({
    action: z.literal('cutCheckpoint'),
    updatedAt: z.string(),
    timeline: z.unknown(),
    settings: z.unknown(),
  }),
  z.object({
    action: z.literal('cutSave'),
    revision,
    updatedAt: z.string(),
    timeline: z.unknown(),
    settings: z.unknown().optional(),
    format: z.enum(['9:16', '16:9', '1:1', '4:5']),
  }),
  scriptBrief
    .pick({ format: true, auto: true, brandId: true })
    .extend({ action: z.literal('production'), revision }),
  z.object({ action: z.literal('pronunciation'), revision, entries: pronunciationDictionary }),
  z.object({ action: z.literal('sceneCheckpoint'), revision, scenes: sceneEdits }),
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
]);
export type EditorCommand = z.infer<typeof editorCommand>;
export type EditorState = {
  posts?: SocialPost[];
  draftScenes?: EditableScene[];
  hasTimelineDraft?: boolean;
  style?: string;
  output?: string;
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
    }
  | { kind: 'quote'; usd: number; characters?: number }
  | { kind: 'audio'; data: string }
  | { kind: 'cut'; document: Project; base: string; draft?: Project }
  | { kind: 'checkpoint' }
  | { kind: 'asset'; asset?: Asset; style?: TextStyle; updatedAt: string };
export function estimateSceneSeconds(text: string) {
  return Math.max(1, Math.ceil((text.trim().match(/\S+/g)?.length ?? 0) / 2.6));
}

export type VoiceProgress = {
  sceneId: string;
  phase: 'queued' | 'synthesis' | 'download' | 'alignment' | 'done' | 'error' | 'skipped';
  fraction?: number;
};
