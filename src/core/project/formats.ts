/** Video formats (SPEC 6). Sizes are the export resolution. */
export const VIDEO_FORMATS = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
} as const;

export type VideoFormat = keyof typeof VIDEO_FORMATS;
export const VIDEO_FORMAT_IDS = Object.keys(VIDEO_FORMATS) as VideoFormat[];

export const DEFAULT_FPS = 30;

/** File-name friendly id, e.g. "16x9". */
export const formatSlug = (format: VideoFormat) => format.replace(':', 'x');
