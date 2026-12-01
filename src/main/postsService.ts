import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { migrateProject } from '@core/project/migrate';
import { estimateSceneSeconds } from '@core/project/scriptEditor';
import {
  normalizeHashtag,
  postGenerateRequestSchema,
  postsAiResponseSchema,
  savedPostsSchema,
  type PlatformPost,
  type PostGenerateRequest,
  type PostPlatform,
  type PostProjectContext,
  type PostsQuote,
  type SavedPosts,
} from '@core/posts';
import { ProviderError } from '../providers';
import type { AiService } from './ai-service';

const PROJECT_DIR_NAME = /^\d{4}-\d{2}-\d{2}_script-[0-9a-f-]{36}$/i;
const POSTS_FILE = 'posts.json';
const OUTPUT_TOKENS = 3200;

const POSTS_PROMPT = `POSTS_GENERATE_V1
You are an expert social-media editorial strategist for Vox-style explainer videos.
Using ONLY the real facts and content from the provided video project JSON, write tailored, ready-to-publish posts for EACH requested platform in request.platforms.

Rules:
- Write STRICTLY in request.language ("vi" = natural, idiomatic Vietnamese; "en" = natural English).
- Never invent numbers, statistics, or claims that are not in the video script.
- Match the requested editorial style (request.style):
  * "curious": open with an intriguing question, contrast, or surprising fact from the video.
  * "educational": structured, clear, authoritative explainer summary with key takeaways.
  * "storytelling": warm, narrative hook that leads the reader smoothly into the core insight.
  * "punchy": crisp, high-energy, short-sentence scroll-stopper built for fast mobile feeds.
- Tailor EACH requested platform natively (never copy-paste the same text across platforms!):
  * "youtube": SEO-friendly, high-CTR title (<= 95 chars). Rich description: 2-sentence hook above the fold, concise bullet takeaways, chapter timestamps if provided in project.chapters, a clear subscribe/comment CTA, 5-8 relevant #hashtags, and 6-12 search keywords in keywords[].
  * "tiktok": Short punchy hook title (<= 75 chars). Snappy, mobile-first caption (<= 320 chars) with an engaging comment prompt and 6-10 discoverable #hashtags (mix niche + broad).
  * "facebook": Scroll-stopping opening line, 2-3 short scannable paragraphs with clear spacing that spark discussion, a warm CTA inviting comments/shares, and 4-6 clean #hashtags.
- Every hashtag in hashtags[] MUST start with "#" and contain no spaces.
- Incorporate request.extraNotes naturally if non-empty.
- Return valid JSON matching the exact schema with one entry per platform in request.platforms.`;

function validateProjectFile(dataDir: string, file: string) {
  const parts = file.split(/[/\\]/);
  const folder = parts.at(-2) ?? '';
  if (!PROJECT_DIR_NAME.test(folder)) throw new ProviderError('invalid');
  const allowed = ['projects', 'demo-projects'].some(
    (area) => join(dataDir, area, folder, 'project.json') === file,
  );
  if (
    !allowed ||
    !existsSync(file) ||
    realpathSync(file) !== join(realpathSync(dataDir), parts.at(-3)!, folder, 'project.json')
  ) {
    throw new ProviderError('invalid');
  }
  const project = migrateProject(JSON.parse(readFileSync(file, 'utf8')));
  if (!project.script.promptVersion) throw new ProviderError('invalid');
  return project;
}

function formatChapterTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function readSavedPosts(projectFile: string): SavedPosts | null {
  const path = join(dirname(projectFile), POSTS_FILE);
  if (!existsSync(path)) return null;
  try {
    return savedPostsSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    return null;
  }
}

function writeSavedPosts(projectFile: string, data: SavedPosts): SavedPosts {
  const dir = dirname(projectFile);
  const checked = savedPostsSchema.parse({
    ...data,
    projectFile,
    updatedAt: new Date().toISOString(),
  });
  const tmp = join(dir, `.posts-${randomUUID()}.tmp`);
  try {
    writeFileSync(tmp, JSON.stringify(checked, null, 2), { flag: 'wx' });
    renameSync(tmp, join(dir, POSTS_FILE));
  } finally {
    rmSync(tmp, { force: true });
  }
  return checked;
}

export function loadProjectPosts(dataDir: string, projectFile: string): PostProjectContext {
  const project = validateProjectFile(dataDir, projectFile);
  const voicesByScene = new Map((project.script.voices ?? []).map((v) => [v.sceneId, v]));
  const totalSec = project.script.scenes.reduce((sum, scene) => {
    const v = voicesByScene.get(scene.id);
    if (v?.durationMs) return sum + v.durationMs / 1000;
    return (
      sum + (scene.draft?.seconds ?? estimateSceneSeconds(scene.narration, project.meta.language))
    );
  }, 0);

  return {
    projectFile,
    title: project.meta.title,
    language: project.meta.language,
    format: project.settings.format,
    sceneCount: project.script.scenes.length,
    estimatedSeconds: Math.max(1, Math.round(totalSec)),
    topic: project.script.brief?.topic ?? project.meta.title,
    sceneSnippets: project.script.scenes.map((scene) => ({
      title: scene.title,
      onScreen: scene.draft?.onScreen ?? '',
      narration: scene.narration,
    })),
    saved: readSavedPosts(projectFile),
  };
}

function buildPostsPrompt(dataDir: string, request: PostGenerateRequest) {
  const project = validateProjectFile(dataDir, request.projectFile);
  const voicesByScene = new Map((project.script.voices ?? []).map((v) => [v.sceneId, v]));
  let cursor = 0;
  const chapters: string[] = [];
  const scenes = project.script.scenes.map((scene, idx) => {
    const v = voicesByScene.get(scene.id);
    const sec = v?.durationMs
      ? v.durationMs / 1000
      : (scene.draft?.seconds ?? estimateSceneSeconds(scene.narration, project.meta.language));
    chapters.push(`${formatChapterTime(cursor)} ${scene.title}`);
    cursor += sec;
    return {
      index: idx + 1,
      title: scene.title.slice(0, 140),
      onScreen: (scene.draft?.onScreen ?? '').slice(0, 140),
      narration: scene.narration.slice(0, 400),
    };
  });

  const payload = {
    request: {
      platforms: request.platforms,
      style: request.style,
      language: request.language,
      extraNotes: request.extraNotes,
    },
    project: {
      title: project.meta.title,
      format: project.settings.format,
      language: project.meta.language,
      topic: project.script.brief?.topic ?? project.meta.title,
      purpose: project.script.brief?.purpose ?? '',
      audience: project.script.brief?.audience ?? '',
      tone: project.script.brief?.tone ?? '',
      durationSeconds: Math.max(1, Math.round(cursor)),
      chapters: chapters.slice(0, 20),
      scenes: scenes.slice(0, 40),
    },
  };
  const prompt = `${POSTS_PROMPT}\nPOSTS_CONTEXT_JSON\n${JSON.stringify(payload)}`;
  const schema = z.toJSONSchema(postsAiResponseSchema, { target: 'draft-7' });
  const inputBytes = Buffer.byteLength(prompt) + Buffer.byteLength(JSON.stringify(schema)) + 512;
  return { prompt, schema, inputBytes };
}

export function quoteProjectPosts(
  dataDir: string,
  ai: Pick<AiService, 'quoteScript'>,
  rawRequest: unknown,
): PostsQuote {
  const request = postGenerateRequestSchema.parse(rawRequest);
  const { inputBytes } = buildPostsPrompt(dataDir, request);
  const quote = ai.quoteScript(inputBytes, OUTPUT_TOKENS);
  return {
    usd: quote.usd,
    estimatedInputTokens: Math.ceil(inputBytes / 4),
    estimatedOutputTokens: OUTPUT_TOKENS,
  };
}

function normalizePost(post: PlatformPost): PlatformPost {
  const seen = new Set<string>();
  const hashtags: string[] = [];
  for (const tag of post.hashtags) {
    const clean = normalizeHashtag(tag);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      hashtags.push(clean);
    }
  }
  return {
    ...post,
    title: post.title.trim(),
    body: post.body.trim(),
    cta: post.cta?.trim() || undefined,
    hashtags,
    keywords: post.keywords?.map((k) => k.trim()).filter(Boolean),
  };
}

export async function generateProjectPosts(
  dataDir: string,
  ai: Pick<AiService, 'generateFor'>,
  rawRequest: unknown,
): Promise<SavedPosts> {
  const request = postGenerateRequestSchema.parse(rawRequest);
  const { prompt, schema, inputBytes } = buildPostsPrompt(dataDir, request);
  const result = await ai.generateFor(
    'script',
    { prompt, schema, maxTokens: OUTPUT_TOKENS },
    inputBytes,
  );
  const cleaned = result.text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  let parsed: z.infer<typeof postsAiResponseSchema>;
  try {
    parsed = postsAiResponseSchema.parse(JSON.parse(cleaned));
  } catch {
    throw new ProviderError('response');
  }
  const existing = readSavedPosts(request.projectFile);
  const merged: Partial<Record<PostPlatform, PlatformPost>> = {
    ...(existing?.posts ?? {}),
  };
  for (const item of parsed.posts) {
    merged[item.platform] = normalizePost(item);
  }
  return writeSavedPosts(request.projectFile, {
    projectFile: request.projectFile,
    updatedAt: new Date().toISOString(),
    language: request.language,
    style: request.style,
    extraNotes: request.extraNotes,
    posts: merged,
  });
}

export function saveProjectPosts(
  dataDir: string,
  projectFile: string,
  rawSaved: unknown,
): SavedPosts {
  validateProjectFile(dataDir, projectFile);
  const parsed = savedPostsSchema.parse(rawSaved);
  const normalized: Partial<Record<PostPlatform, PlatformPost>> = {};
  for (const key of ['youtube', 'tiktok', 'facebook'] as const) {
    const entry = parsed.posts[key];
    if (entry) normalized[key] = normalizePost(entry);
  }
  return writeSavedPosts(projectFile, {
    ...parsed,
    projectFile,
    posts: normalized,
  });
}
