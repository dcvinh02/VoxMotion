import { z } from 'zod';

export const BRAND_LOGO_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'svg'] as const;
export const BRAND_INTRO_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'] as const;
export const BRAND_INTRO_VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov'] as const;
export const BRAND_INTRO_EXTENSIONS = [
  ...BRAND_INTRO_IMAGE_EXTENSIONS,
  ...BRAND_INTRO_VIDEO_EXTENSIONS,
] as const;

export const LOGO_CORNER_PRESETS = {
  topLeft: { x: 0.12, y: 0.1 },
  topRight: { x: 0.88, y: 0.1 },
  bottomLeft: { x: 0.12, y: 0.88 },
  bottomRight: { x: 0.88, y: 0.88 },
  center: { x: 0.5, y: 0.5 },
} as const;

export type LogoCornerPreset = keyof typeof LOGO_CORNER_PRESETS;

export const brandLogoSchema = z.object({
  enabled: z.boolean().default(false),
  file: z.string().max(260).nullable().default(null),
  name: z.string().max(240).default(''),
  width: z.number().int().positive().max(8192).optional(),
  height: z.number().int().positive().max(8192).optional(),
  /** Normalized center X position (0..1) on the video frame. */
  x: z.number().min(0).max(1).default(0.88),
  /** Normalized center Y position (0..1) on the video frame. */
  y: z.number().min(0).max(1).default(0.1),
  /** Logo width relative to video width (0.04..0.45). */
  scale: z.number().min(0.04).max(0.45).default(0.14),
  /** Logo opacity (0.1..1). */
  opacity: z.number().min(0.1).max(1).default(0.92),
});

export const brandIntroSchema = z.object({
  enabled: z.boolean().default(false),
  file: z.string().max(260).nullable().default(null),
  name: z.string().max(240).default(''),
  kind: z.enum(['image', 'video']).nullable().default(null),
  /** Display duration in seconds (adjustable for image intros; probed for videos). */
  durationSeconds: z.number().min(0.5).max(30).default(3),
  hasAudio: z.boolean().default(false),
  width: z.number().int().positive().max(8192).optional(),
  height: z.number().int().positive().max(8192).optional(),
});

export const brandSettingsSchema = z.object({
  logo: brandLogoSchema.default(() => brandLogoSchema.parse({})),
  intro: brandIntroSchema.default(() => brandIntroSchema.parse({})),
  updatedAt: z.string().default(() => new Date().toISOString()),
});

export const brandSettingsPatchSchema = z.object({
  logo: z
    .object({
      enabled: z.boolean().optional(),
      x: z.number().min(0).max(1).optional(),
      y: z.number().min(0).max(1).optional(),
      scale: z.number().min(0.04).max(0.45).optional(),
      opacity: z.number().min(0.1).max(1).optional(),
    })
    .optional(),
  intro: z
    .object({
      enabled: z.boolean().optional(),
      durationSeconds: z.number().min(0.5).max(30).optional(),
    })
    .optional(),
});

export type BrandLogoConfig = z.infer<typeof brandLogoSchema>;
export type BrandIntroConfig = z.infer<typeof brandIntroSchema>;
export type BrandSettings = z.infer<typeof brandSettingsSchema>;
export type BrandSettingsPatch = z.infer<typeof brandSettingsPatchSchema>;

export interface BrandState {
  settings: BrandSettings;
  logoPreviewUrl: string | null;
  introPreviewUrl: string | null;
}

/** Resolved absolute paths and numeric config passed to the render worker. */
export interface RenderBrandConfig {
  logo?: {
    path: string;
    x: number;
    y: number;
    scale: number;
    opacity: number;
  };
  intro?: {
    path: string;
    kind: 'image' | 'video';
    durationSeconds: number;
    hasAudio: boolean;
  };
}

export function defaultBrandSettings(): BrandSettings {
  return brandSettingsSchema.parse({});
}
