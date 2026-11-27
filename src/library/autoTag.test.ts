import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodeWav } from '../audio/wav';
import { tagAudio, tagImage } from './autoTag';

const RATE = 8000;
function noise(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 31 - 1;
  };
}
const tone = (hz: number, time: number) => Math.sin(2 * Math.PI * hz * time);

describe('content recognition', () => {
  it('meets 90% for each of music, SFX and ambience on shuffled-name synthetic samples', () => {
    const confusion: Record<string, Record<string, number>> = {};
    const kinds = ['music', 'sfx', 'ambience', 'voice'] as const;
    const fixtures = mkdtempSync(join(tmpdir(), 'vox-sound-labels-'));
    try {
      for (const [group, kind] of kinds.entries()) {
        confusion[kind] = {};
        for (let seed = 1; seed <= 12; seed++) {
          const random = noise(seed * 21);
          const duration = kind === 'sfx' ? 0.12 + seed / 10 : 7 + seed / 8;
          const samples = Float32Array.from({ length: duration * RATE }, (_, index) => {
            const t = index / RATE;
            if (kind === 'sfx') return random() * Math.exp(-t * (8 + seed)) * 0.8;
            if (kind === 'ambience')
              return random() * 0.13 + tone(40 + seed, t) * (0.03 + tone(0.17, t) * 0.01);
            if (kind === 'voice') {
              const phrase = (t + 0.4 * tone(0.21, t)) % 1.6;
              const formant = tone(95 + seed * 3, t) + 0.25 * tone(420, t);
              return phrase < 0.53 ? formant * 0.15 * Math.max(0, tone(3.4 + 0.12 * seed, t)) : 0;
            }
            const beat = 60 / (84 + 4 * seed);
            return (
              0.15 * tone(110 + seed, t) +
              (0.41 * tone(68, t) + 0.21 * tone(330, t)) * Math.exp(-(t % beat) * 13)
            );
          });
          const name = `audio (${((group * 12 + seed) * 37) % 101}).wav`;
          const file = join(fixtures, name);
          writeFileSync(file, encodeWav(samples, { sampleRate: RATE, channels: 1 }));
          const observed = tagAudio(readFileSync(file), duration);
          const row = confusion[kind]!;
          row[observed.kind] = (row[observed.kind] ?? 0) + 1;
          expect(observed.audio.duration, name).toBe(duration);
          expect(Number.isFinite(observed.audio.loudness), name).toBe(true);
        }
      }
    } finally {
      rmSync(fixtures, { recursive: true, force: true });
    }
    process.stdout.write(`Synthetic auto-tag benchmark: ${JSON.stringify(confusion)}\n`);
    for (const kind of ['music', 'sfx', 'ambience'])
      expect((confusion[kind]?.[kind] ?? 0) / 12, kind).toBeGreaterThanOrEqual(0.9);
  });

  it('recognizes visual groups from pixels and returns a mask only for a sufficiently distinct photo background', () => {
    const samples = [
      {
        name: 'IMG_0231.png',
        expected: 'photograph',
        width: 1200,
        height: 900,
        vector: false,
        parts: 0,
        pixel: (x: number, y: number) =>
          x > 9 && x < 54 && y > 9 && y < 54
            ? [(x * 57) % 256, (y * 61) % 256, (x * y * 43) % 256, 255]
            : [245, 245, 245, 255],
      },
      {
        name: 'IMG_4134.svg',
        expected: 'illustration',
        width: 500,
        height: 500,
        vector: true,
        parts: 12,
        pixel: (x: number, y: number) =>
          x > 17 && y > 12 ? [x * 2, y * 3, 140, 255] : [0, 0, 0, 0],
      },
      {
        name: 'IMG_9123.png',
        expected: 'background',
        width: 1920,
        height: 720,
        vector: false,
        parts: 0,
        pixel: (x: number, y: number) => [x * 3, y * 2, 120, 255],
      },
      {
        name: 'IMG_0706.svg',
        expected: 'icon',
        width: 128,
        height: 128,
        vector: true,
        parts: 0,
        pixel: (x: number, y: number) =>
          x > 15 && x < 49 && y > 15 && y < 49 ? [190, 66, 20, 255] : [0, 0, 0, 0],
      },
    ];
    for (const sample of samples) {
      const rgba = Array.from({ length: 4096 }, (_, i) =>
        sample.pixel(i % 64, Math.floor(i / 64)),
      ).flat();
      const input = { width: sample.width, height: sample.height, size: 64, rgba };
      const result = tagImage(input, sample.vector, sample.parts, true);
      expect(result.analysis.visual, sample.name).toBe(sample.expected);
      expect(result.analysis.width).toBe(sample.width);
      if (sample.expected === 'photograph') {
        expect(result.analysis.mask).toBeTruthy();
        expect(tagImage(input, false, 0, false).analysis.photoStyle).toBe('pasted');
        input.rgba[0] = 12;
        expect(tagImage(input, false, 0, true).analysis.photoStyle).toBe('pasted');
      }
    }
  });
});
