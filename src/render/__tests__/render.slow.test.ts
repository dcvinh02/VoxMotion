import http from 'node:http';
import https from 'node:https';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readWavInfo } from '@audio/wav';
import { AppError } from '@core/errors';
import { VIDEO_FORMATS, VIDEO_FORMAT_IDS } from '@core/project/formats';
import { exportFileFor, prepareDemoProject } from '../../main/demoProject';
import { resolveRenderRuntime } from '../../main/renderRuntime';
import { partialPathFor, renderProject } from '../renderProject';
import { extractWav, probe } from './probe';

/**
 * Real renders (B1.1). Needs `npm run build` (Remotion bundle) and `npm run prepare:render`
 * (browser). Run with `npm run test:render`.
 */
const runtime = resolveRenderRuntime({
  packaged: false,
  resourcesPath: '',
  projectRoot: resolve(__dirname, '../../..'),
});
let data: string;
let temp: string;
const remoteCalls: string[] = [];
const oldTmp = process.env.TMPDIR;

beforeAll(() => {
  if (runtime.missing.length)
    throw new Error(`Render runtime missing: ${runtime.missing.join(', ')}`);
  data = mkdtempSync(join(tmpdir(), 'voxmotion-render-'));
  temp = join(data, 'tmp');
  mkdirSync(temp, { recursive: true });
  // Everything the browser and FFmpeg write temporarily goes here (as in the app's worker).
  process.env.TMPDIR = temp;
  process.env.TEMP = temp;
  process.env.TMP = temp;
  // Rendering must not use the internet: record any non-loopback request.
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(url)) remoteCalls.push(url);
    return realFetch(input, init);
  });
  for (const mod of [http, https]) {
    const original = mod.request.bind(mod);
    vi.spyOn(mod, 'request').mockImplementation(((...args: Parameters<typeof http.request>) => {
      const first = args[0] as unknown;
      const host =
        typeof first === 'string' || first instanceof URL
          ? new URL(String(first)).hostname
          : ((first as { hostname?: string; host?: string } | undefined)?.hostname ??
            (first as { host?: string } | undefined)?.host);
      if (host && !['127.0.0.1', 'localhost', '::1'].includes(String(host)))
        remoteCalls.push(String(host));
      return original(...args);
    }) as typeof http.request);
  }
});

afterAll(() => {
  process.env.TMPDIR = oldTmp;
  vi.restoreAllMocks();
  rmSync(data, { recursive: true, force: true });
});

describe('render the 10 s demo', () => {
  it.each(VIDEO_FORMAT_IDS)(
    '%s: right size, length (±1 frame) and valid audio, offline',
    async (format) => {
      const folder = prepareDemoProject(data, format);
      const output = exportFileFor(folder.dir, format);
      const progress: number[] = [];
      const result = await renderProject({
        project: folder.project,
        projectDir: folder.dir,
        output,
        bundleDir: runtime.bundleDir,
        browserExecutable: runtime.browserExecutable,
        onProgress: (p) => progress.push(p.progress),
      });
      const { width, height } = VIDEO_FORMATS[format];
      expect(result).toMatchObject({ width, height, durationInFrames: 300, fps: 30 });
      expect(progress.at(-1)).toBe(1);
      for (let i = 1; i < progress.length; i++)
        expect(progress[i]!).toBeGreaterThanOrEqual(progress[i - 1]!);

      const info = await probe(output);
      const video = info.streams.find((s) => s.codec_type === 'video')!;
      const audio = info.streams.find((s) => s.codec_type === 'audio')!;
      expect(video).toMatchObject({ codec_name: 'h264', width, height });
      expect(Math.abs(Number(video.duration) - 10)).toBeLessThanOrEqual(1 / 30);
      if (video.nb_frames) expect(Math.abs(Number(video.nb_frames) - 300)).toBeLessThanOrEqual(1);
      expect(audio.codec_name).toBe('aac');
      expect(Number(audio.sample_rate)).toBeGreaterThanOrEqual(44_100);
      expect(info.meta).toMatchObject({ width, height, audioCodec: 'aac' });

      const wav = join(data, `check-${format.replace(':', 'x')}.wav`);
      await extractWav(output, wav);
      const level = readWavInfo(readFileSync(wav));
      expect(Math.abs(level.durationSec - 10)).toBeLessThanOrEqual(1 / 30 + 0.03);
      expect(level.rms).toBeGreaterThan(0.01);
      expect(existsSync(partialPathFor(output))).toBe(false);
      expect(remoteCalls).toEqual([]);
    },
  );

  it('cancelling stops the render and leaves no video behind', async () => {
    const folder = prepareDemoProject(data, '16:9');
    const output = join(folder.dir, 'exports', 'cancelled.mp4');
    const controller = new AbortController();
    const render = renderProject({
      project: folder.project,
      projectDir: folder.dir,
      output,
      bundleDir: runtime.bundleDir,
      browserExecutable: runtime.browserExecutable,
      signal: controller.signal,
      onProgress: (p) => {
        if (p.progress > 0.3) controller.abort();
      },
    });
    await expect(render).rejects.toBeInstanceOf(AppError);
    await expect(render).rejects.toMatchObject({ kind: 'cancelled' });
    expect(existsSync(output)).toBe(false);
    expect(existsSync(partialPathFor(output))).toBe(false);
    expect(readdirSync(join(folder.dir, 'exports')).filter((f) => f.includes('cancelled'))).toEqual(
      [],
    );
  });
});
