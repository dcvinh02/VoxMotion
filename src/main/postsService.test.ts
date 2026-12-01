import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LibraryStore } from '../library/store';
import { mockAdapters } from './dev/providerMock';
import { generateScript, saveScriptDraft } from './scriptDraft';
import {
  generateProjectPosts,
  loadProjectPosts,
  quoteProjectPosts,
  saveProjectPosts,
} from './postsService';

describe('postsService', () => {
  let dir: string;
  let store: LibraryStore;
  let projectFile: string;

  const mockAi = {
    quoteScript: (inputBytes: number, outputTokens: number) => {
      const usd = Number(
        ((inputBytes / 1_000_000) * 1.2 + (outputTokens / 1_000_000) * 4).toFixed(6),
      );
      return { usd, vnd: Math.round(usd * 25000) };
    },
    generateFor: (
      _task: 'script',
      input: { prompt: string; schema?: Record<string, unknown>; maxTokens?: number },
    ) =>
      mockAdapters.llm.generate({
        ...input,
        model: 'demo-editorial',
        maxTokens: input.maxTokens ?? 4000,
      }),
  };

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'vox-posts-'));
    mkdirSync(join(dir, 'library'));
    store = new LibraryStore(dir);
    const result = await generateScript(
      {
        topic: 'Tại sao trời lại mưa',
        purpose: 'Giải thích vòng tuần hoàn nước',
        audience: 'Người xem phổ thông',
        tone: 'Gần gũi, dễ hiểu',
        seconds: 12,
        language: 'vi',
        format: '16:9',
        sources: [],
      },
      store,
      mockAi,
    );
    const saved = saveScriptDraft(dir, store, result, false);
    projectFile = saved.projectFile;
  });

  afterEach(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('loads context, quotes, generates YouTube/TikTok/Facebook posts, and persists edits', async () => {
    const ctx = loadProjectPosts(dir, projectFile);
    expect(ctx.title).toBe('Tại sao trời lại mưa');
    expect(ctx.sceneCount).toBeGreaterThanOrEqual(2);
    expect(ctx.saved).toBeNull();

    const request = {
      projectFile,
      platforms: ['youtube', 'tiktok', 'facebook'] as const,
      style: 'curious' as const,
      language: 'vi' as const,
      extraNotes: 'Nhắc người xem đăng ký kênh',
    };
    const quote = quoteProjectPosts(dir, mockAi, request);
    expect(quote.usd).toBeGreaterThan(0);

    const generated = await generateProjectPosts(dir, mockAi, request);
    expect(generated.posts.youtube?.title).toContain('Tại sao trời lại mưa');
    expect(generated.posts.tiktok?.hashtags.every((h) => h.startsWith('#'))).toBe(true);
    expect(generated.posts.facebook?.body.length).toBeGreaterThan(20);

    // Reloading from disk returns persisted posts.
    const reloaded = loadProjectPosts(dir, projectFile);
    expect(reloaded.saved?.posts.youtube?.title).toBe(generated.posts.youtube?.title);

    // User edits persist cleanly.
    const edited = saveProjectPosts(dir, projectFile, {
      ...generated,
      posts: {
        ...generated.posts,
        tiktok: {
          ...generated.posts.tiktok!,
          title: 'Tiêu đề TikTok đã chỉnh tay',
          hashtags: ['HocNhanh', '#KienThuc'],
        },
      },
    });
    expect(edited.posts.tiktok?.title).toBe('Tiêu đề TikTok đã chỉnh tay');
    expect(edited.posts.tiktok?.hashtags).toEqual(['#HocNhanh', '#KienThuc']);
  });

  it('rejects project paths outside the data directory', () => {
    expect(() => loadProjectPosts(dir, '/etc/passwd')).toThrow();
  });
});
