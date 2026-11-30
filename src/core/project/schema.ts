import { finishedSocialPost } from './social';
import { brandSchema } from '../brand';
import { pronunciationDictionary } from '../speech/pronunciation';
import { audioAssetSchema, DEFAULT_LUFS, loudnessSchema } from './audio';
import { subtitleSchema } from './subtitles';
import { FONT_ID, textStyleSchema } from '../textStyles';
import { customPapersSchema, DEFAULT_PAPER_INTENSITY } from '../paper';
import { sceneVoice, scriptRevision, voiceChoice } from './scriptEditor';
import { draftDetails, scriptBrief } from './scriptDraft';
import { sceneTemplateSchema } from './sceneTemplates';
import { z } from 'zod';
import { VIDEO_FORMAT_IDS, type VideoFormat } from './formats';

/**
 * Project file (project.json) — SPEC 3. Every change to this shape bumps PROJECT_SCHEMA_VERSION
 * and adds a migration in migrate.ts, so older projects keep opening.
 */
export const PROJECT_SCHEMA_VERSION = 6;

const id = z.string().min(1).max(120);
const frames = z.number().int().nonnegative();

/** Timeline tracks, in drawing/mixing order (SPEC 3). */
export const TRACK_KINDS = [
  'scenes',
  'visual',
  'text',
  'subtitles',
  'voice',
  'music',
  'sfx',
  'ambience',
] as const;
export type TrackKind = (typeof TRACK_KINDS)[number];
export const AUDIO_TRACKS: readonly TrackKind[] = ['voice', 'music', 'sfx', 'ambience'];

export const TransformSchema = z.object({
  /** Position of the clip centre, as a share of the frame (0–1). */
  x: z.number().default(0.5),
  y: z.number().default(0.5),
  scale: z.number().positive().default(1),
  rotation: z.number().default(0),
  opacity: z.number().min(0).max(1).default(1),
});

/** An effect from the fixed motion menu (SPEC 6): AI picks a name and parameters, never code. */
export const EffectSchema = z.object({
  name: z.string().min(1),
  params: z.record(z.string(), z.unknown()).default({}),
  startFrame: frames.optional(),
});

export const KeyframeSchema = z.object({
  param: z.string().min(1),
  frame: frames,
  value: z.number(),
  easing: z.enum(['linear', 'easeIn', 'easeOut', 'easeInOut']).default('easeInOut'),
});

export const ClipSchema = z.object({
  id,
  track: z.enum(TRACK_KINDS),
  /** First frame on the timeline. */
  start: frames,
  duration: z.number().int().positive(),
  /** Asset id in project.assets (images, audio…), or null for clips drawn from props. */
  assetRef: id.nullable().default(null),
  transform: TransformSchema.default({ x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 }),
  effects: z.array(EffectSchema).default([]),
  keyframes: z.array(KeyframeSchema).default([]),
  /** Clip-type data, e.g. { text } for text clips, { color } for scene backgrounds, { volume } for audio. */
  props: z.record(z.string(), z.unknown()).default({}),
  locked: z.boolean().default(false),
  hidden: z.boolean().default(false),
});

export const TrackSchema = z.object({
  id,
  kind: z.enum(TRACK_KINDS),
  /** For visual tracks: higher draws in front. */
  depth: z.number().int().default(0),
  volume: z.number().min(0).max(2).default(1),
  muted: z.boolean().default(false),
  clips: z.array(ClipSchema).default([]),
});

export const TimelineSchema = z.object({
  fps: z.number().int().min(1).max(120),
  durationInFrames: z.number().int().positive(),
  tracks: z.array(TrackSchema),
});

export const SourceSchema = z.object({
  id,
  kind: z.enum(['text', 'url', 'file', 'fact']),
  title: z.string().default(''),
  content: z.string().default(''),
  url: z.string().nullable().default(null),
});

export const SceneScriptSchema = z.object({
  id,
  title: z.string().default(''),
  narration: z.string().default(''),
  /** Sources backing numbers, dates and quotes in this scene (SPEC 7). */
  sourceIds: z.array(id).default([]),
  draft: draftDetails.optional(),
});

export const ScriptSchema = z.object({
  status: z.enum(['draft', 'approved']).default('draft'),
  scenes: z.array(SceneScriptSchema).default([]),
  posts: z.array(finishedSocialPost).max(5).optional(),
  brief: scriptBrief.omit({ sources: true }).optional(),
  promptVersion: z.string().optional(),
  history: z.array(scriptRevision).max(50).optional(),
  voices: z.array(sceneVoice).max(2400).optional(),
  voiceChoice: voiceChoice.optional(),
  pronunciation: pronunciationDictionary.optional(),
});

export const AssetSchema = z.object({
  id,
  type: z.enum(['image', 'svg', 'audio', 'video', 'font']),
  /** Path relative to the project folder, with forward slashes. */
  file: z
    .string()
    .min(1)
    .refine(
      (p) => !p.startsWith('/') && !/^[a-zA-Z]:/.test(p) && !p.split(/[\\/]/).includes('..'),
      {
        message: 'Asset paths must stay inside the project folder',
      },
    ),
  name: z.string().default(''),
  license: z.string().default(''),
  source: z.string().default(''),
  audio: audioAssetSchema.optional(),
  libraryAssetId: z.number().int().positive().optional(),
  paperMask: z
    .string()
    .max(16000)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/)
    .optional(),
});

export const ProjectSettingsSchema = z.object({
  brand: brandSchema.optional(),
  format: z.enum(VIDEO_FORMAT_IDS as [VideoFormat, ...VideoFormat[]]),
  paper: z.string().default('cream'),
  customPapers: customPapersSchema.default([]),
  paperIntensity: z.number().int().min(0).max(100).default(DEFAULT_PAPER_INTENSITY),
  style: z.string().default('default'),
  palette: z.array(z.string()).default([]),
  subtitleStyle: z.string().default('default'),
  paperEdge: z.number().min(0).max(2).optional(),
  paperShadow: z.number().min(0).max(2).optional(),
  paperJitter: z.number().min(0).max(2).optional(),
  ducking: z.number().min(0).max(1).optional(),
  loudness: loudnessSchema.default(DEFAULT_LUFS),
});

export const ExportRecordSchema = z.object({
  id,
  format: z.enum(VIDEO_FORMAT_IDS as [VideoFormat, ...VideoFormat[]]),
  file: z.string().min(1),
  createdAt: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  durationInFrames: z.number().int().positive(),
  fps: z.number().int().positive(),
});

export const ProjectMetaSchema = z.object({
  id,
  title: z.string().min(1).max(300),
  costUsd: z.number().nonnegative().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Sample project shipped for testing the engine. */
  demo: z.boolean().default(false),
  /** Made with the development-only mock providers (SPEC 10). */
  mock: z.boolean().default(false),
  language: z.enum(['vi', 'en']).default('vi'),
});

export const ProjectSchema = z.object({
  schemaVersion: z.literal(PROJECT_SCHEMA_VERSION),
  meta: ProjectMetaSchema,
  sources: z.array(SourceSchema).default([]),
  script: ScriptSchema.default({ status: 'draft', scenes: [] }),
  timeline: TimelineSchema,
  settings: ProjectSettingsSchema,
  assets: z.array(AssetSchema).default([]),
  exports: z.array(ExportRecordSchema).default([]),
});

export type Project = z.infer<typeof ProjectSchema>;
export type ProjectInput = z.input<typeof ProjectSchema>;
export type Timeline = z.infer<typeof TimelineSchema>;
export type Track = z.infer<typeof TrackSchema>;
export type Clip = z.infer<typeof ClipSchema>;
export type Asset = z.infer<typeof AssetSchema>;
export type ExportRecord = z.infer<typeof ExportRecordSchema>;

/** Checks the timeline for problems the schema alone cannot see. */
export function timelineProblems(project: Project): string[] {
  const problems: string[] = [];
  const { timeline } = project;
  const subtitleIntervals: { start: number; end: number }[] = [];
  const assetIds = new Set(project.assets.map((a) => a.id));
  const clipIds = new Set<string>();
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (clip.track !== track.kind)
        problems.push(`clip ${clip.id} is on a ${track.kind} track but says ${clip.track}`);
      if (clipIds.has(clip.id)) problems.push(`duplicate clip id ${clip.id}`);
      clipIds.add(clip.id);
      if (clip.start + clip.duration > timeline.durationInFrames) {
        problems.push(`clip ${clip.id} ends after the video`);
      }
      if ('subtitles' in clip.props) {
        const subtitle = subtitleSchema.safeParse(clip.props.subtitles);
        if (track.kind !== 'subtitles' || !subtitle.success)
          problems.push(`clip ${clip.id} has invalid subtitle data`);
        else {
          const { words, font } = subtitle.data;
          const last = words.at(-1);
          if (last && last.endMs * timeline.fps > clip.duration * 1000)
            problems.push(`clip ${clip.id} subtitle words extend past the clip`);
          if (
            FONT_ID.test(font) &&
            !project.assets.some((asset) => asset.id === clip.assetRef && asset.type === 'font')
          )
            problems.push(`clip ${clip.id} subtitles need a local font asset`);
          if (last && !clip.hidden && !track.muted)
            subtitleIntervals.push({
              start: Math.round((clip.start * 1000) / timeline.fps) + words[0]!.startMs,
              end: Math.round((clip.start * 1000) / timeline.fps) + last.endMs,
            });
        }
      }
      if ('textStyle' in clip.props) {
        const style = textStyleSchema.safeParse(clip.props.textStyle);
        if (track.kind !== 'text' || !style.success)
          problems.push(`clip ${clip.id} has an invalid text style`);
        else if (
          FONT_ID.test(style.data.font) &&
          !project.assets.some((asset) => asset.id === clip.assetRef && asset.type === 'font')
        )
          problems.push(`clip ${clip.id} text style needs a local font asset`);
      }
      if ('template' in clip.props) {
        const template = sceneTemplateSchema.safeParse(clip.props.template);
        if (track.kind !== 'scenes' || !template.success)
          problems.push(`clip ${clip.id} has an invalid scene template`);
        else if (
          template.data.approvedMapRef &&
          (template.data.id !== 'map' || template.data.approvedMapRef !== clip.assetRef)
        )
          problems.push(`clip ${clip.id} map approval must match its asset reference`);
      }
      if (clip.assetRef && !assetIds.has(clip.assetRef))
        problems.push(`clip ${clip.id} uses missing asset ${clip.assetRef}`);
    }
  }
  subtitleIntervals.sort((a, b) => a.start - b.start);
  if (subtitleIntervals.some((item, i) => i > 0 && item.start < subtitleIntervals[i - 1]!.end))
    problems.push('Active subtitle clips must not overlap');
  return problems;
}
