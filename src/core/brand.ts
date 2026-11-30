import type { Project } from './project/schema';
import { z } from 'zod';

const image = z
  .string()
  .max(700_000)
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/);
const line = z.string().trim().max(160);
export const brandSchema = z.object({
  id: z.string().uuid(),
  name: line.min(1),
  logo: image.optional(),
  portrait: image.optional(),
  contacts: z.array(z.object({ label: line, value: line })).max(8),
  callToAction: line,
  color: z.string().regex(/^#[a-f0-9]{6}$/i),
  font: z.enum(['sans-serif', 'serif', 'monospace']),
  watermark: z.object({
    position: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']),
    opacity: z.number().min(0).max(1),
  }),
  opening: line,
  closing: line,
});
export const brandLibrary = z.object({
  profiles: z.array(brandSchema).max(30),
  defaultId: z.string().uuid().nullable(),
});
export type Brand = z.infer<typeof brandSchema>;
export type BrandLibrary = z.infer<typeof brandLibrary>;
export const brandChoice = z.union([z.string().uuid(), z.literal('none')]).optional();
export function resolveBrand(library: BrandLibrary | undefined, choice?: string) {
  return library?.profiles.find((profile) => profile.id === (choice ?? library.defaultId));
}

export function brandCard(frame: number, duration: number, fps: number, brand: Brand) {
  const cardFrames = fps * 3;
  if (brand.closing && frame >= duration - cardFrames) return 'closing';
  if (brand.opening && frame < cardFrames) return 'opening';
  return undefined;
}

export function addBrandBookends(project: Project): Project {
  const brand = project.settings.brand;
  if (!brand?.opening && !brand?.closing) return project;
  const { timeline } = project;
  const intro = brand.opening ? timeline.fps * 3 : 0;
  const outro = brand.closing ? timeline.fps * 3 : 0;
  return {
    ...project,
    timeline: {
      ...timeline,
      durationInFrames: timeline.durationInFrames + intro + outro,
      tracks: timeline.tracks.map((track) => ({
        ...track,
        clips: track.clips.map((clip) => ({ ...clip, start: clip.start + intro })),
      })),
    },
  };
}
