import { z } from 'zod';
import { MOTIONS } from '../motion';
import { SCENE_TEMPLATE_IDS } from './sceneTemplates';

const short = z.string().trim().min(1).max(300);
export const SCENE_COMPLEXITY_IDS = ['light', 'standard', 'rich'] as const;
export type SceneComplexity = (typeof SCENE_COMPLEXITY_IDS)[number];
export const SCENE_COMPLEXITY_LAYERS: Record<
  SceneComplexity,
  { minLayers: number; maxLayers: number; visualRequests: number }
> = {
  light: { minLayers: 2, maxLayers: 4, visualRequests: 3 },
  standard: { minLayers: 3, maxLayers: 6, visualRequests: 5 },
  rich: { minLayers: 5, maxLayers: 9, visualRequests: 7 },
};
export const MAX_SCRIPT_SECONDS = 900;
export const scriptBrief = z.object({
  format: z.enum(['9:16', '16:9', '1:1', '4:5']).optional(),
  complexity: z.enum(SCENE_COMPLEXITY_IDS).optional(),
  auto: z.boolean().optional(),
  attachments: z
    .array(z.object({ id: z.string().regex(/^[a-f0-9]{64}$/), name: z.string().min(1).max(200) }))
    .max(40)
    .optional(),
  imageIds: z.array(z.number().int().positive()).max(40).optional(),
  topic: short,
  purpose: short,
  audience: short,
  tone: short,
  seconds: z.number().int().min(6).max(MAX_SCRIPT_SECONDS),
  language: z.enum(['vi', 'en']),
  field: z.string().max(48).optional(),
  sources: z
    .array(
      z.object({
        title: short,
        content: z.string().trim().min(1).max(1600),
        source: z.string().trim().max(500),
      }),
    )
    .max(12),
});

export const ASSET_ROLES = ['background', 'midground', 'hero', 'accent'] as const;
export const ASSET_SIZES = ['full', 'large', 'medium', 'small'] as const;
export const ASSET_ZONES = [
  'center',
  'left',
  'right',
  'top',
  'bottom',
  'upper-left',
  'upper-right',
  'lower-left',
  'lower-right',
] as const;
export type AssetRole = (typeof ASSET_ROLES)[number];
export type AssetSize = (typeof ASSET_SIZES)[number];
export type AssetZone = (typeof ASSET_ZONES)[number];

export const KEYFRAME_EASINGS = ['linear', 'easeIn', 'easeOut', 'easeInOut'] as const;
export type KeyframeEasing = (typeof KEYFRAME_EASINGS)[number];

export const ASSET_MOTION_INTENTS = ['static', 'entrance', 'subtle', 'choreographed'] as const;
export type AssetMotionIntent = (typeof ASSET_MOTION_INTENTS)[number];

export const DIRECTOR_INTENTS = [
  'hook',
  'context',
  'mechanism',
  'comparison',
  'data',
  'geography',
  'story',
  'takeaway',
] as const;
export type DirectorIntent = (typeof DIRECTOR_INTENTS)[number];

export const DIRECTOR_AESTHETICS = [
  'paper-cutout',
  'photo-collage',
  'newspaper',
  'infographic',
  'map-focus',
  'minimal-editorial',
] as const;
export type DirectorAesthetic = (typeof DIRECTOR_AESTHETICS)[number];

export const DIRECTOR_COMPOSITIONS = [
  'focal-center',
  'asymmetric-split',
  'layered-depth',
  'diagonal-flow',
  'vertical-stack',
  'grid-compare',
  'open-canvas',
] as const;
export type DirectorComposition = (typeof DIRECTOR_COMPOSITIONS)[number];

export const DIRECTOR_TITLE_MODES = [
  'none',
  'opening-banner',
  'emphasis-stamp',
  'chapter-card',
  'floating-callout',
] as const;
export type DirectorTitleMode = (typeof DIRECTOR_TITLE_MODES)[number];

export const DIRECTOR_TITLE_ZONES = ['top', 'upper-left', 'center', 'bottom-safe'] as const;
export type DirectorTitleZone = (typeof DIRECTOR_TITLE_ZONES)[number];

export const DIRECTOR_MOTION_MODES = [
  'static',
  'subtle',
  'object-driven',
  'camera-driven',
  'combined',
] as const;
export type DirectorMotionMode = (typeof DIRECTOR_MOTION_MODES)[number];

export const DIRECTOR_CAMERAS = [
  'locked',
  'slow-push',
  'slow-pull',
  'pan-left-right',
  'pan-right-left',
  'parallax-depth',
] as const;
export type DirectorCamera = (typeof DIRECTOR_CAMERAS)[number];

export const DIRECTOR_TRANSITIONS = [
  'cut',
  'paperSlide',
  'paperTear',
  'pageTurn',
  'paperFold',
] as const;
export type DirectorTransition = (typeof DIRECTOR_TRANSITIONS)[number];

export const DIRECTOR_WARNING_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type DirectorWarningLevel = (typeof DIRECTOR_WARNING_LEVELS)[number];

export const assetKeyframe = z.object({
  at: z.number().min(0).max(1),
  dx: z.number().min(-0.45).max(0.45),
  dy: z.number().min(-0.45).max(0.45),
  scale: z.number().min(0.4).max(1.8),
  rotation: z.number().min(-45).max(45),
  opacity: z.number().min(0).max(1),
  easing: z.enum(KEYFRAME_EASINGS),
});
export type AssetKeyframe = z.infer<typeof assetKeyframe>;

export const assetRequest = z.object({
  kind: z.enum(['visual', 'music', 'sfx', 'ambience']),
  description: z.string().trim().min(1).max(160),
  category: z.string().max(80),
  tags: z.array(z.string().trim().min(1).max(80)).max(5),
  role: z.enum(ASSET_ROLES).optional(),
  size: z.enum(ASSET_SIZES).optional(),
  zone: z.enum(ASSET_ZONES).optional(),
  trigger: z.string().trim().max(80).optional(),
  keyframes: z.array(assetKeyframe).max(6).optional(),
  /** True if core to script meaning/character/fact (must never be auto-dropped). */
  essential: z.boolean().optional(),
  /** Intentional overlap for collage depth or callout annotation onto a hero. */
  intentionalOverlap: z.boolean().optional(),
  /** Role within the scene's Motion Budget. */
  motionIntent: z.enum(ASSET_MOTION_INTENTS).optional(),
});

export const strictAssetRequest = assetRequest.extend({
  role: z.enum(ASSET_ROLES),
  size: z.enum(ASSET_SIZES),
  zone: z.enum(ASSET_ZONES),
  trigger: z.string().trim().max(80),
  keyframes: z.array(assetKeyframe).max(6),
  essential: z.boolean(),
  intentionalOverlap: z.boolean(),
  motionIntent: z.enum(ASSET_MOTION_INTENTS),
});

export const sceneDirectorPlan = z.object({
  intent: z.enum(DIRECTOR_INTENTS).default('context'),
  aesthetic: z.enum(DIRECTOR_AESTHETICS).default('paper-cutout'),
  composition: z.enum(DIRECTOR_COMPOSITIONS).default('focal-center'),
  titleMode: z.enum(DIRECTOR_TITLE_MODES).default('opening-banner'),
  titleZone: z.enum(DIRECTOR_TITLE_ZONES).default('top'),
  motionMode: z.enum(DIRECTOR_MOTION_MODES).default('subtle'),
  camera: z.enum(DIRECTOR_CAMERAS).default('locked'),
  transition: z.enum(DIRECTOR_TRANSITIONS).default('cut'),
  continuityNote: z.string().trim().max(200).optional(),
});
export type SceneDirectorPlan = z.infer<typeof sceneDirectorPlan>;

export const strictSceneDirectorPlan = z.object({
  intent: z.enum(DIRECTOR_INTENTS),
  aesthetic: z.enum(DIRECTOR_AESTHETICS),
  composition: z.enum(DIRECTOR_COMPOSITIONS),
  titleMode: z.enum(DIRECTOR_TITLE_MODES),
  titleZone: z.enum(DIRECTOR_TITLE_ZONES),
  motionMode: z.enum(DIRECTOR_MOTION_MODES),
  camera: z.enum(DIRECTOR_CAMERAS),
  transition: z.enum(DIRECTOR_TRANSITIONS),
  continuityNote: z.string().trim().max(200),
});

export const directorWarningSchema = z.object({
  level: z.enum(DIRECTOR_WARNING_LEVELS),
  code: z.string().min(1).max(80),
  message: z.string().min(1).max(400),
  suggestion: z.string().min(1).max(400),
  slot: z.number().int().min(0).optional(),
  requiresConfirmation: z.boolean().optional(),
});
export type DirectorWarning = z.infer<typeof directorWarningSchema>;

export const prunedAssetRecordSchema = z.object({
  description: z.string().max(160),
  category: z.string().max(80),
  reason: z.string().max(300),
});
export type PrunedAssetRecord = z.infer<typeof prunedAssetRecordSchema>;

export const sceneDirectorReportSchema = z.object({
  warnings: z.array(directorWarningSchema).max(20).default([]),
  prunedAssets: z.array(prunedAssetRecordSchema).max(16).default([]),
  autoFixes: z.array(z.string().max(300)).max(24).default([]),
  qualityScore: z.number().min(0).max(100).default(100),
});
export type SceneDirectorReport = z.infer<typeof sceneDirectorReportSchema>;

export const draftScene = z.object({
  title: short,
  narration: z.string().trim().min(1).max(800),
  /** Optional on-screen headline; leave "" when director.titleMode is "none"! */
  onScreen: z.string().trim().max(300),
  seconds: z.number().int().min(3).max(15),
  template: z.enum(SCENE_TEMPLATE_IDS),
  textStyle: z.string().max(80),
  effects: z.array(z.enum(Object.keys(MOTIONS) as [keyof typeof MOTIONS])).max(5),
  cues: z.array(z.object({ at: z.number().min(0).max(15), label: short })).max(6),
  requests: z.array(assetRequest).max(12),
  claims: z.array(z.object({ value: short, sourceId: short })).max(12),
  director: sceneDirectorPlan.optional(),
});

export const draftResponse = z.object({
  title: short,
  scenes: z.array(draftScene).min(2).max(200),
});

export const strictDraftResponse = z.object({
  title: short,
  scenes: z
    .array(
      draftScene.extend({
        requests: z.array(strictAssetRequest).max(12),
        director: strictSceneDirectorPlan,
      }),
    )
    .min(2)
    .max(200),
});

export const draftDetails = draftScene.extend({
  cues: z
    .array(
      draftScene.shape.cues.element.extend({
        keyword: short.optional(),
        effect: z.enum(Object.keys(MOTIONS) as [keyof typeof MOTIONS]).optional(),
      }),
    )
    .max(6),
  onScreen: z.string().trim().max(300),
  matches: z.array(z.object({ id: z.number().int().positive(), name: short }).nullable()),
  issues: z.array(z.string()),
  director: sceneDirectorPlan.optional(),
  directorReport: sceneDirectorReportSchema.optional(),
});

export type ScriptBrief = z.infer<typeof scriptBrief>;
export type ScriptResponse = z.infer<typeof draftResponse>;
export type AssetRequest = z.infer<typeof assetRequest>;
export type DraftDetails = z.infer<typeof draftDetails>;
export type ScriptQuote = { usd: number; vnd: number };
export type ScriptRun = {
  folder: string;
  projectFile: string;
  title: string;
  scenes: DraftDetails[];
  mock: boolean;
};
