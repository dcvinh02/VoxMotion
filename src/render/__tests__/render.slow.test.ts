import { RenderInternals } from '@remotion/renderer';
import { PNG } from 'pngjs';
import { alphaMask } from '../../library/recognitionModels';
import { DEFAULT_SETTINGS } from '@core/settings';
import { ensureDataLayout } from '../../main/dataDir';
import { importFonts } from '../../main/typographyLibrary';
import http from 'node:http';
import https from 'node:https';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readWavInfo } from '@audio/wav';
import { AppError } from '@core/errors';
import { VIDEO_FORMATS, VIDEO_FORMAT_IDS } from '@core/project/formats';
import { exportFileFor, prepareDemoProject } from '../../main/demoProject';
import { resolveRenderRuntime } from '../../main/renderRuntime';
import { partialPathFor, renderProject } from '../renderProject';
import { projectSubtitleClips } from '@core/project/subtitles';
import { parseSync } from 'subtitle';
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
  rmSync(data, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
});

describe('render the 10 s demo', () => {
  it.each(VIDEO_FORMAT_IDS)(
    '%s: right size, length (±1 frame) and valid audio, offline',
    async (format) => {
      let settings = DEFAULT_SETTINGS;
      if (format === '9:16') {
        ensureDataLayout(data);
        const fixture = resolve(
          'node_modules/@fontsource/be-vietnam-pro/files/be-vietnam-pro-vietnamese-600-normal.woff2',
        );
        const imported = importFonts(data, [fixture]);
        expect(imported.imported).toHaveLength(1);
        settings = {
          ...settings,
          subtitlePreference: { style: 'paper', font: imported.imported[0]!.id },
        };
      }
      const folder = prepareDemoProject(data, format, new Date(), settings);
      if (format === '9:16') {
        const photo = new PNG({ width: 96, height: 48 });
        for (let i = 0; i < photo.data.length; i += 4) photo.data.set([238, 18, 47, 255], i);
        const file = 'assets/masked-photo.png';
        writeFileSync(join(folder.dir, file), PNG.sync.write(photo));
        const prediction = Float32Array.from({ length: 100 }, (_, i) => (i % 10 < 5 ? 0.99 : 0.01));
        const paperMask = alphaMask(prediction, 10, 96, 48);
        expect(paperMask).toBeTruthy();
        folder.project.assets.push({
          id: 'masked-photo',
          type: 'image',
          file,
          paperMask,
          name: 'Masked photo',
          source: '',
          license: '',
        });
        const clip = folder.project.timeline.tracks.find(({ kind }) => kind === 'visual')!
          .clips[0]!;
        clip.assetRef = 'masked-photo';
        clip.props.photoStyle = 'cutout';
        const scene = folder.project.timeline.tracks.find(({ kind }) => kind === 'scenes')!
          .clips[0]!;
        delete scene.props.template;
      }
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

      if (format === '9:16') {
        const frameFile = join(temp, 'cutout-frame.png');
        await RenderInternals.callFf({
          bin: 'ffmpeg',
          args: [
            '-v',
            'error',
            '-ss',
            '1.25',
            '-i',
            output,
            '-vf',
            'scale=180:320',
            '-frames:v',
            '1',
            '-y',
            frameFile,
          ],
          indent: false,
          logLevel: 'error',
          binariesDirectory: null,
          cancelSignal: undefined,
        });
        const frame = PNG.sync.read(readFileSync(frameFile));
        const red = [0, 0];
        for (let y = 120; y < 150; y++)
          for (let x = 50; x < 130; x++) {
            const byte = (y * frame.width + x) * 4;
            if (
              frame.data[byte]! > 165 &&
              frame.data[byte + 1]! < 85 &&
              frame.data[byte + 2]! < 100
            )
              red[x < 90 ? 0 : 1]!++;
          }
        expect(red[0]).toBeGreaterThan(200);
        expect(red[1]).toBeLessThan(red[0]! / 4);
      }
      const tracks = projectSubtitleClips(folder.project);
      if (format === '9:16')
        expect(folder.project.assets.find(({ id }) => id === tracks[0]?.clip.assetRef)?.type).toBe(
          'font',
        );
      const cues = tracks.flatMap(({ cues: list }) => list);
      for (const extension of ['srt', 'vtt'] as const) {
        const file = output.replace(/\.mp4$/u, `.${extension}`);
        const content = readFileSync(file, 'utf8');
        const parsed = parseSync(content);
        if (extension === 'vtt') expect(parsed[0]?.type).toBe('header');
        else expect(content).toMatch(/^1\n/u);
        const sidecar = parsed.filter((node) => node.type === 'cue');
        expect(sidecar).toHaveLength(cues.length);
        sidecar.forEach(({ data: { start, end } }, i) => {
          expect(Math.abs(start - cues[i]!.startMs)).toBeLessThanOrEqual(1000 / result.fps);
          expect(Math.abs(end - cues[i]!.endMs)).toBeLessThanOrEqual(1000 / result.fps);
        });
        expect(content).toContain('5 tỷ');
        expect(content).not.toContain('năm tỷ');
      }

      const meter = await RenderInternals.callFf({
        bin: 'ffmpeg',
        args: [
          '-hide_banner',
          '-i',
          output,
          '-vn',
          '-af',
          'loudnorm=print_format=json',
          '-f',
          'null',
          '-',
        ],
        indent: false,
        logLevel: 'error',
        binariesDirectory: null,
        cancelSignal: undefined,
      });
      const measurement = JSON.parse(meter.stderr.match(/\{\s*"input_i"[\s\S]*?\}/u)![0]);
      expect(
        Math.abs(Number(measurement.input_i) - folder.project.settings.loudness),
      ).toBeLessThanOrEqual(1);
      expect(Number(measurement.input_tp)).toBeLessThanOrEqual(-1);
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
