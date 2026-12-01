import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RenderInternals } from '@remotion/renderer';
import { PNG } from 'pngjs';
import { afterEach, describe, expect, it } from 'vitest';
import { applyBranding } from './applyBranding';

function makeSolidPng(w: number, h: number, r: number, g: number, b: number, a = 255): Buffer {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) {
    png.data[i * 4] = r;
    png.data[i * 4 + 1] = g;
    png.data[i * 4 + 2] = b;
    png.data[i * 4 + 3] = a;
  }
  return PNG.sync.write(png);
}

describe('applyBranding', () => {
  let work: string | undefined;

  afterEach(() => {
    if (work) rmSync(work, { recursive: true, force: true });
    work = undefined;
  });

  it('prepends an opening image intro cleanly using Remotion bundled FFmpeg filters', async () => {
    work = mkdtempSync(join(tmpdir(), 'vox-branding-ff-'));
    const greenPng = join(work, 'green.png');
    const introPng = join(work, 'intro.png');
    const inputMp4 = join(work, 'main.mp4');
    const outputMp4 = join(work, 'final.mp4');
    writeFileSync(greenPng, makeSolidPng(320, 180, 34, 170, 68, 255));
    writeFileSync(introPng, makeSolidPng(160, 160, 20, 80, 230, 255));

    // Create a 1-second 320x180 green base video + stereo silence audio track using only bundled filters.
    await RenderInternals.callFf({
      bin: 'ffmpeg',
      args: [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-loop',
        '1',
        '-framerate',
        '30',
        '-t',
        '1',
        '-i',
        greenPng,
        '-f',
        'lavfi',
        '-t',
        '1',
        '-i',
        'anullsrc=channel_layout=stereo:sample_rate=48000',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        inputMp4,
      ],
      indent: false,
      logLevel: 'error',
      binariesDirectory: null,
      cancelSignal: undefined,
    });

    const introOffset = await applyBranding(inputMp4, outputMp4, work, {
      width: 320,
      height: 180,
      fps: 30,
      brand: {
        intro: { path: introPng, kind: 'image', durationSeconds: 1, hasAudio: false },
      },
    });

    expect(introOffset).toBe(1);
    expect(existsSync(outputMp4)).toBe(true);

    // Probe final duration (~2 seconds: 1s intro + 1s main).
    const probe = await RenderInternals.callFf({
      bin: 'ffprobe',
      args: ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', outputMp4],
      indent: false,
      logLevel: 'error',
      binariesDirectory: null,
      cancelSignal: undefined,
    });
    const dur = Number(JSON.parse(probe.stdout).format.duration);
    expect(dur).toBeGreaterThan(1.8);
    expect(dur).toBeLessThan(2.3);

    // Extract a frame at t=0.4s (blue intro centered in 320x180) and t=1.5s (green main video).
    const introFrame = join(work, 'f-intro.png');
    const mainFrame = join(work, 'f-main.png');
    for (const [ss, out] of [
      ['0.4', introFrame],
      ['1.5', mainFrame],
    ] as const) {
      await RenderInternals.callFf({
        bin: 'ffmpeg',
        args: [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-ss',
          ss,
          '-i',
          outputMp4,
          '-frames:v',
          '1',
          out,
        ],
        indent: false,
        logLevel: 'error',
        binariesDirectory: null,
        cancelSignal: undefined,
      });
    }
    const idxCenter = (90 * 320 + 160) * 4;
    const pIntro = PNG.sync.read(readFileSync(introFrame));
    expect(pIntro.data[idxCenter + 2]!).toBeGreaterThan(180); // blue intro center

    const pMain = PNG.sync.read(readFileSync(mainFrame));
    expect(pMain.data[idxCenter + 1]!).toBeGreaterThan(130); // green main video center
  });
});
