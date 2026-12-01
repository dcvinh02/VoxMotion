import { z } from 'zod';
import type { VideoFormat } from './project/formats';

export const POST_PLATFORMS = ['youtube', 'tiktok', 'facebook'] as const;
export type PostPlatform = (typeof POST_PLATFORMS)[number];

export const POST_STYLES = ['curious', 'educational', 'storytelling', 'punchy'] as const;
export type PostStyle = (typeof POST_STYLES)[number];

export const postGenerateRequestSchema = z.object({
  projectFile: z.string().min(1).max(4096),
  platforms: z.array(z.enum(POST_PLATFORMS)).min(1).max(3),
  style: z.enum(POST_STYLES).default('curious'),
  language: z.enum(['vi', 'en']).default('vi'),
  extraNotes: z.string().max(600).default(''),
});

export const platformPostSchema = z.object({
  platform: z.enum(POST_PLATFORMS),
  title: z.string().min(1).max(240),
  body: z.string().min(1).max(5000),
  hashtags: z.array(z.string().min(1).max(80)).max(30).default([]),
  cta: z.string().max(300).optional(),
  keywords: z.array(z.string().min(1).max(80)).max(25).optional(),
});

export const postsAiResponseSchema = z.object({
  posts: z.array(platformPostSchema).min(1).max(3),
});

export const savedPostsSchema = z.object({
  projectFile: z.string().min(1),
  updatedAt: z.string(),
  language: z.enum(['vi', 'en']).default('vi'),
  style: z.enum(POST_STYLES).default('curious'),
  extraNotes: z.string().max(600).default(''),
  posts: z
    .object({
      youtube: platformPostSchema.optional(),
      tiktok: platformPostSchema.optional(),
      facebook: platformPostSchema.optional(),
    })
    .default({}),
});

export type PostGenerateRequest = z.infer<typeof postGenerateRequestSchema>;
export type PlatformPost = z.infer<typeof platformPostSchema>;
export type SavedPosts = z.infer<typeof savedPostsSchema>;

export interface PostProjectContext {
  projectFile: string;
  title: string;
  language: 'vi' | 'en';
  format: VideoFormat;
  sceneCount: number;
  estimatedSeconds: number;
  topic: string;
  sceneSnippets: { title: string; onScreen: string; narration: string }[];
  saved: SavedPosts | null;
}

export interface PostsQuote {
  usd: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
}

export function normalizeHashtag(raw: string): string {
  const cleaned = raw.trim().replace(/^#+/, '').replace(/\s+/g, '');
  return cleaned ? `#${cleaned}` : '';
}

export function formatPostForCopy(post: PlatformPost): string {
  const lines: string[] = [];
  if (post.title.trim()) lines.push(post.title.trim());
  if (post.body.trim()) lines.push('', post.body.trim());
  if (post.cta?.trim()) lines.push('', post.cta.trim());
  const tags = post.hashtags.map(normalizeHashtag).filter(Boolean);
  if (tags.length) lines.push('', tags.join(' '));
  return lines.join('\n').trim();
}
