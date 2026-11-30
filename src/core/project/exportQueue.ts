import { z } from 'zod';
import { VIDEO_FORMATS, VIDEO_FORMAT_IDS } from './formats';

export const exportPreset = z.object({
  name: z.string().trim().min(1).max(80),
  ratio: z.enum([...VIDEO_FORMAT_IDS, 'custom'] as const),
  width: z.number().int().min(16).max(7680),
  height: z.number().int().min(16).max(7680),
  resolution: z.union([z.literal(720), z.literal(1080), z.literal(1440), z.literal(2160)]),
  fps: z.union([z.literal(24), z.literal(25), z.literal(30), z.literal(60)]),
  format: z.enum(['mp4', 'mov', 'webm', 'gif', 'png', 'm4a']),
  codec: z.enum(['h264', 'h265', 'vp9', 'prores']),
  quality: z.number().int().min(0).max(51),
  videoKbps: z.number().int().min(0).max(100000),
  audioKbps: z.number().int().min(64).max(320),
  lufs: z.number().min(-24).max(-10),
  subtitles: z.enum(['burn', 'sidecar', 'none']),
  directory: z.string().max(4096).optional(),
});
export type ExportPreset = z.infer<typeof exportPreset>;
export const defaultExportPreset: ExportPreset = {
  name: 'TikTok',
  ratio: '9:16',
  width: 1080,
  height: 1920,
  resolution: 1080,
  fps: 30,
  format: 'mp4',
  codec: 'h264',
  quality: 20,
  videoKbps: 0,
  audioKbps: 192,
  lufs: -14,
  subtitles: 'burn',
};
export const exportPresets = [
  defaultExportPreset,
  { ...defaultExportPreset, name: 'Reels' },
  { ...defaultExportPreset, name: 'Shorts' },
  { ...defaultExportPreset, name: 'YouTube', ratio: '16:9' },
  { ...defaultExportPreset, name: 'Facebook', ratio: '4:5' },
] satisfies ExportPreset[];
export function exportSize(preset: ExportPreset) {
  if (preset.ratio === 'custom') return { width: preset.width, height: preset.height };
  const frame = VIDEO_FORMATS[preset.ratio];
  const scaled = (dimension: number) =>
    Math.round((dimension * preset.resolution) / (2 * Math.min(frame.width, frame.height))) * 2;
  return { width: scaled(frame.width), height: scaled(frame.height) };
}
export function exportStem(
  template: string,
  project: string,
  preset: ExportPreset,
  date: Date,
  version: number,
) {
  const { width, height } = exportSize(preset);
  const iso = date.toISOString();
  const vars = {
    project,
    preset: preset.name,
    ratio: preset.ratio === 'custom' ? `${width}x${height}` : preset.ratio.replace(':', 'x'),
    resolution: `${width}x${height}`,
    date: iso.slice(0, 10),
    time: iso.slice(11, 19).replaceAll(':', ''),
    version: String(version),
  };
  return (
    template
      .replace(
        /\{(project|preset|ratio|resolution|date|time|version)\}/g,
        (_, key: keyof typeof vars) => vars[key],
      )
      .replace(/[<>:"/\\|?*]/g, '-')
      .split('')
      .map((character) => (character.charCodeAt(0) < 32 ? '-' : character))
      .join('')
      .trim()
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 120)
      .replace(/[. ]+$/g, '') || 'video'
  );
}
export type QueueRow = {
  id: string;
  project: string;
  preset: string;
  output: string;
  status: 'queued' | 'running' | 'paused' | 'done' | 'failed' | 'cancelled';
  priority: number;
  progress: number;
  error?: string;
};
export const queueCommand = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list') }),
  z.object({ action: z.literal('directory') }),
  z.object({
    action: z.enum(['add', 'plan']),
    file: z.string().max(4096),
    presets: z.array(exportPreset).min(1).max(20),
    template: z.string().max(200),
    timestamp: z.string().datetime().optional(),
    directory: z.string().max(4096).optional(),
    collision: z.enum(['number', 'overwrite']),
  }),
  z.object({ action: z.literal('concurrency'), count: z.number().int().min(1).max(8) }),
  z.object({ action: z.enum(['pause', 'cancel', 'retry', 'prioritize']), id: z.string().uuid() }),
]);
export type QueueCommand = z.infer<typeof queueCommand>;
export type QueueState = {
  rows: QueueRow[];
  concurrency: number;
  directory?: string;
  plan?: { requested: string; output: string; collision: boolean }[];
};
