import { z } from 'zod';

export const LIBRARY_KINDS = [
  'image',
  'svg',
  'map',
  'music',
  'sfx',
  'ambience',
  'voice',
  'font',
  'text-style',
] as const;
export const assetKind = z.enum(LIBRARY_KINDS);
export const reviewState = z.enum(['pending', 'approved', 'rejected']);
export const categorySlug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(60);
export const categoryLabel = z.string().trim().min(1).max(100);

export const assetInput = z.object({
  path: z
    .string()
    .max(1000)
    .regex(/^[^/\\:]+(?:\/[^/\\:]+)*$/)
    .refine((path) =>
      path.split('/').every((part) => part !== '.' && part !== '..' && !part.includes('\0')),
    ),
  categoryId: z.number().int().positive(),
  kind: assetKind,
  name: z.string().trim().min(1).max(200),
  labels: z
    .object({
      vi: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
      en: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
    })
    .default({ vi: [], en: [] }),
  description: z.string().max(4000).default(''),
  parts: z
    .array(z.object({ id: z.string().max(160), type: z.string().max(80) }))
    .max(1000)
    .default([]),
  audio: z
    .object({
      duration: z.number().nonnegative().optional(),
      bpm: z.number().positive().optional(),
      mood: z.string().max(80).optional(),
      genre: z.string().max(80).optional(),
      looping: z.boolean().optional(),
      loudness: z.number().optional(),
      brightness: z.number().optional(),
    })
    .optional(),
  analysis: z
    .object({
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      transparency: z.number().min(0).max(1),
      dominant: z.string().regex(/^#[0-9a-f]{6}$/),
      visual: z.enum(['photograph', 'illustration', 'background', 'icon']),
      photoStyle: z.enum(['pasted', 'cutout']),
      mask: z
        .string()
        .max(16000)
        .regex(/^[A-Za-z0-9+/]+={0,2}$/)
        .optional(),
      maskAttempted: z.boolean(),
    })
    .optional(),
  source: z.string().max(1000).default(''),
  license: z.string().max(300).default(''),
  review: reviewState.default('pending'),
  confidence: z.number().min(0).max(1).optional(),
  importBatch: z.string().max(100).optional(),
});

export const libraryQuery = z.object({
  text: z.string().max(300).default(''),
  categoryId: z.number().int().positive().optional(),
  labels: z.array(z.string().trim().min(1).max(80)).max(6).default([]),
  review: reviewState.optional(),
  kinds: z.array(assetKind).max(9).optional(),
  source: z.string().max(1000).optional(),
  color: z
    .string()
    .regex(/^#[a-f0-9]{6}$/i)
    .optional(),
  mood: z.string().max(80).optional(),
  duration: z.enum(['short', 'medium', 'long']).optional(),
  tempo: z.enum(['slow', 'fast']).optional(),
  sort: z.enum(['relevance', 'newest', 'name', 'duration', 'recent']).optional(),
  collection: z.string().max(80).optional(),
  trash: z.boolean().optional(),
  count: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).default(24),
  offset: z.number().int().nonnegative().max(1_000_000).default(0),
});
export const categoryEdit = z.object({
  id: z.number().int().positive().optional(),
  parentId: z.number().int().positive(),
  slug: categorySlug,
  vi: categoryLabel,
  en: categoryLabel,
});
export type LibraryAsset = z.output<typeof assetInput> & {
  id: number;
  thumbnail: string | null;
  visited?: number;
  uses: number;
};
export type LibraryQuery = z.input<typeof libraryQuery>;
export type CategoryEdit = z.input<typeof categoryEdit>;
export type LibraryCategory = {
  id: number;
  parentId: number | null;
  slug: string;
  vi: string;
  en: string;
  path: string;
  root: string;
};
export type LibrarySearch = { items: LibraryAsset[]; more: boolean; total?: number };

export const libraryChange = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(500),
  categoryId: z.number().int().positive().optional(),
  labels: assetInput.shape.labels.unwrap().optional(),
  tags: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  license: z.string().max(300).optional(),
  collection: z.string().trim().min(1).max(80).optional(),
  removeFromCollection: z.boolean().optional(),
  trash: z.boolean().optional(),
  visit: z.boolean().optional(),
});
export type LibraryChange = z.input<typeof libraryChange>;
export type LibraryOverview = {
  counts: Record<number, number>;
  collections: string[];
  sources: string[];
  moods: string[];
  colors: string[];
};
export const LIBRARY_ASSET_MIME = 'application/x-voxmotion-library-asset';
