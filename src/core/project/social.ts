import { z } from 'zod';

export const SOCIAL_PLATFORMS = {
  TikTok: { width: 1080, height: 1920, caption: 2200 },
  Facebook: { width: 1080, height: 1080, caption: 5000 },
  YouTube: { width: 1280, height: 720, caption: 5000 },
  Instagram: { width: 1080, height: 1920, caption: 2200 },
  LinkedIn: { width: 1200, height: 627, caption: 3000 },
} as const;
export const platform = z.enum(['TikTok', 'Facebook', 'YouTube', 'Instagram', 'LinkedIn']);
export const socialSettings = z.object({
  enabled: z.boolean(),
  platforms: z
    .array(platform)
    .min(1)
    .max(5)
    .refine((values) => new Set(values).size === values.length),
  language: z.enum(['vi', 'en']),
  tone: z.string().trim().max(100),
  length: z.enum(['short', 'medium', 'long']),
  hashtagCount: z.number().int().min(0).max(20),
  fixedHashtags: z
    .array(
      z
        .string()
        .trim()
        .regex(/^#?[\p{L}\p{N}_]+$/u)
        .max(60),
    )
    .max(20),
  emoji: z.boolean(),
  cover: z.boolean(),
});
export type SocialSettings = z.infer<typeof socialSettings>;
export const DEFAULT_SOCIAL: SocialSettings = {
  enabled: false,
  platforms: ['YouTube'],
  language: 'vi',
  tone: '',
  length: 'medium',
  hashtagCount: 3,
  fixedHashtags: [],
  emoji: false,
  cover: false,
};
export const socialPost = z.object({
  platform,
  title: z.string().min(1).max(300),
  body: z.string().min(1).max(8000),
  hashtags: z.array(z.string().max(80)).max(30),
  claims: z.array(z.object({ value: z.string().max(300), sourceId: z.string().max(120) })).max(20),
});
export const socialResponse = z.array(socialPost).min(1).max(5);
export const finishedSocialPost = socialPost.extend({
  issues: z.array(z.string()),
  cover: z.boolean(),
});
export type SocialPost = z.infer<typeof finishedSocialPost>;

export function formatSocialPost(post: z.infer<typeof socialPost>, settings: SocialSettings) {
  const limit = SOCIAL_PLATFORMS[post.platform].caption;
  const suggested = { short: 280, medium: 900, long: limit }[settings.length];
  const emojiPattern = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\uFE0F|\u200D|\u20E3/gu;
  const text = (value: string) => (settings.emoji ? value : value.replace(emojiPattern, '')).trim();
  const truncate = (value: string, size: number) => {
    const chars = [...value];
    if (chars.length <= size) return value;
    const shortened = chars.slice(0, Math.max(0, size - 1)).join('');
    const boundary = shortened.lastIndexOf(' ');
    return (
      (boundary > shortened.length * 0.8 ? shortened.slice(0, boundary) : shortened).trimEnd() +
      (size > 0 ? '…' : '')
    );
  };
  const tags = new Map<string, string>();
  for (const raw of [...settings.fixedHashtags, ...post.hashtags]) {
    const match = /^#?([\p{L}\p{N}_]+)$/u.exec(raw.trim());
    if (match && !tags.has(match[1]!.toLowerCase()))
      tags.set(match[1]!.toLowerCase(), '#' + match[1]);
  }
  const hashtags = [...tags.values()].slice(0, settings.hashtagCount);
  const title = truncate(text(post.title), 100);
  const body = truncate(
    text(post.body)
      .replace(/(?:^|\s)#[\p{L}\p{N}_]+/gu, ' ')
      .trim(),
    Math.min(suggested, limit - [...title].length - [...hashtags.join(' ')].length - 4),
  );
  return { ...post, title, body, hashtags, cover: settings.cover };
}

export function socialText(post: SocialPost) {
  return [post.title, post.body, post.hashtags.join(' ')].filter(Boolean).join('\n\n');
}
