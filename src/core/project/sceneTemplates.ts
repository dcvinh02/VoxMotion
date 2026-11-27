import { z } from 'zod';
import { VIDEO_FORMATS, type VideoFormat } from './formats';

export const SCENE_TEMPLATE_IDS = [
  'hook',
  'chapter',
  'number',
  'bar',
  'line',
  'pie',
  'timeline',
  'map',
  'compare',
  'list',
  'quote',
  'steps',
  'photo',
  'closing',
] as const;

export const SCENE_VARIANTS = ['stack', 'split', 'feature'] as const;
export const SCENE_PLATFORMS = ['auto', 'reels', 'tiktok', 'shorts', 'feed', 'landscape'] as const;

export type SceneTemplateId = (typeof SCENE_TEMPLATE_IDS)[number];
export type SceneVariant = (typeof SCENE_VARIANTS)[number];
export type ScenePlatform = (typeof SCENE_PLATFORMS)[number];

const copy = z.string().max(2400).default('');
const item = z.object({ label: copy, text: copy });
const ratio = z.number().min(0).max(1);
export const sceneTemplateSchema = z
  .object({
    id: z.enum(SCENE_TEMPLATE_IDS),
    variant: z.enum(SCENE_VARIANTS).default('stack'),
    platform: z.enum(SCENE_PLATFORMS).default('auto'),
    title: copy,
    subtitle: copy,
    value: copy,
    items: z.array(item).max(6).default([]),
    series: z
      .array(z.object({ label: copy, value: z.number().min(-1e15).max(1e15) }))
      .max(6)
      .default([]),
    pins: z
      .array(z.object({ x: ratio, y: ratio }))
      .max(6)
      .default([]),
    // Set when adopting a reviewed library map. It must match the scene's local asset reference.
    approvedMapRef: z.string().min(1).max(120).optional(),
    mapAspect: z.number().min(0.1).max(10).default(1.5),
  })
  .refine(({ id, series }) => id !== 'pie' || series.every(({ value }) => value >= 0), {
    path: ['series'],
    message: 'Pie slices must be nonnegative',
  });
export type SceneTemplate = z.output<typeof sceneTemplateSchema>;
export type SceneTemplateInput = z.input<typeof sceneTemplateSchema>;

export function sceneTemplateMediaRef(
  scene: SceneTemplate,
  clipAssetRef: string | null,
): string | null {
  if (scene.id === 'photo') return clipAssetRef;
  return scene.id === 'map' && scene.approvedMapRef === clipAssetRef ? clipAssetRef : null;
}

export interface SceneRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export function inset(rect: SceneRect, x: number, y = x): SceneRect {
  return { x: rect.x + x, y: rect.y + y, w: rect.w - 2 * x, h: rect.h - 2 * y };
}

/** Internal conservative allowances [top, right, bottom, left], as fractions of the export frame. */
const INSETS = {
  reels: [0.12, 0.15, 0.25, 0.08],
  tiktok: [0.12, 0.19, 0.26, 0.08],
  shorts: [0.11, 0.17, 0.24, 0.08],
  feed: [0.09, 0.08, 0.11, 0.08],
  landscape: [0.1, 0.08, 0.12, 0.08],
} as const;

export function sceneSafeRect(format: VideoFormat, platform: ScenePlatform): SceneRect {
  const { width, height } = VIDEO_FORMATS[format];
  const preset =
    platform === 'auto'
      ? format === '9:16'
        ? 'tiktok'
        : format === '16:9'
          ? 'landscape'
          : 'feed'
      : platform;
  const [top, right, bottom, left] = INSETS[preset];
  return {
    x: width * left,
    y: height * top,
    w: width * (1 - left - right),
    h: height * (1 - top - bottom),
  };
}

export function splitSceneRect(
  rect: SceneRect,
  horizontal: boolean,
  fraction: number,
  gap: number,
): [SceneRect, SceneRect] {
  const available = (horizontal ? rect.w : rect.h) - gap;
  const first = available * fraction;
  if (horizontal)
    return [
      { ...rect, w: first },
      { ...rect, x: rect.x + first + gap, w: available - first },
    ];
  return [
    { ...rect, h: first },
    { ...rect, y: rect.y + first + gap, h: available - first },
  ];
}

export function sceneRegions(
  format: VideoFormat,
  variant: SceneVariant,
  platform: ScenePlatform,
  bottom?: number,
) {
  const safe = sceneSafeRect(format, platform);
  if (bottom !== undefined) safe.h = Math.min(safe.h, bottom - safe.y);
  const gap = Math.min(safe.w, safe.h) * 0.045;
  if (variant === 'split') {
    const [heading, content] = splitSceneRect(safe, true, format === '16:9' ? 0.39 : 0.43, gap);
    return { safe, heading, content };
  }
  const [first, second] = splitSceneRect(safe, false, variant === 'feature' ? 0.66 : 0.3, gap);
  return {
    safe,
    heading: variant === 'feature' ? second : first,
    content: variant === 'feature' ? first : second,
  };
}

export const sceneSuggestionSchema = z
  .array(
    z.object({
      id: z.string().regex(/^[a-z0-9-]{1,48}$/),
      label: z.object({
        vi: z.string().trim().min(1).max(80),
        en: z.string().trim().min(1).max(80),
      }),
      templates: z
        .array(z.enum(SCENE_TEMPLATE_IDS))
        .min(1)
        .max(SCENE_TEMPLATE_IDS.length)
        .refine((list) => new Set(list).size === list.length),
    }),
  )
  .max(32)
  .refine((packs) => new Set(packs.map((pack) => pack.id)).size === packs.length);

export type SceneSuggestion = z.infer<typeof sceneSuggestionSchema>[number];

export const DEFAULT_SCENE_SUGGESTIONS: SceneSuggestion[] = [
  {
    id: 'education',
    label: { vi: 'Giáo dục', en: 'Education' },
    templates: ['hook', 'chapter', 'steps', 'timeline', 'list'],
  },
  {
    id: 'news',
    label: { vi: 'Tin tức', en: 'News' },
    templates: ['hook', 'number', 'map', 'timeline', 'quote'],
  },
  {
    id: 'business',
    label: { vi: 'Kinh doanh', en: 'Business' },
    templates: ['number', 'bar', 'line', 'pie', 'compare', 'closing'],
  },
  {
    id: 'real-estate',
    label: { vi: 'Bất động sản', en: 'Real estate' },
    templates: ['photo', 'map', 'compare', 'list', 'closing'],
  },
  {
    id: 'travel',
    label: { vi: 'Du lịch', en: 'Travel' },
    templates: ['hook', 'photo', 'map', 'timeline', 'closing'],
  },
];
