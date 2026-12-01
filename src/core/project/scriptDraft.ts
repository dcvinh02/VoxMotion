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
  light: { minLayers: 3, maxLayers: 5, visualRequests: 4 },
  standard: { minLayers: 5, maxLayers: 7, visualRequests: 6 },
  rich: { minLayers: 7, maxLayers: 10, visualRequests: 9 },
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
});
export const strictAssetRequest = assetRequest.extend({
  role: z.enum(ASSET_ROLES),
  size: z.enum(ASSET_SIZES),
  zone: z.enum(ASSET_ZONES),
  trigger: z.string().trim().max(80),
  keyframes: z.array(assetKeyframe).max(6),
});
export const draftScene = z.object({
  title: short,
  narration: z.string().trim().min(1).max(800),
  onScreen: short,
  seconds: z.number().int().min(3).max(15),
  template: z.enum(SCENE_TEMPLATE_IDS),
  textStyle: z.string().max(80),
  effects: z.array(z.enum(Object.keys(MOTIONS) as [keyof typeof MOTIONS])).max(5),
  cues: z.array(z.object({ at: z.number().min(0).max(15), label: short })).max(6),
  requests: z.array(assetRequest).max(12),
  claims: z.array(z.object({ value: short, sourceId: short })).max(12),
});
export const draftResponse = z.object({
  title: short,
  scenes: z.array(draftScene).min(2).max(200),
});
export const strictDraftResponse = z.object({
  title: short,
  scenes: z
    .array(draftScene.extend({ requests: z.array(strictAssetRequest).max(12) }))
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
