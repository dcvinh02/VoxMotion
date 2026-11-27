import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { audioPlan } from '../core/project/audio';
import { createDemoProject } from '../core/project/demo';
import { duckGain, loopRegion, mixPcm, MIX_RATE } from './mix';
import { encodeWav } from './wav';

it('ducks during the voice interval and joins loops without a jump', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'vox-audio-test-'));
  try {
    const project = createDemoProject('1:1');
    const score = audioPlan(project).clips[0]!;
    const source = join(dir, 'music.wav');
    const output = join(dir, 'mix.raw');
    const sine = Float32Array.from(
      { length: 48000 * 2 },
      (_, i) => 0.2 + (Math.floor(i / 2) / MIX_RATE) * 0.4,
    );
    writeFileSync(source, encodeWav(sine));
    const music = { ...score, kind: 'music' as const, length: 3, gain: 1, fadeIn: 0, fadeOut: 0 };
    const voiceFile = join(dir, 'voice.wav');
    writeFileSync(
      voiceFile,
      encodeWav(Float32Array.from({ length: 48000 }, (_, i) => (i % 2 ? 0.5 : 0))),
    );
    const voice = {
      ...score,
      kind: 'voice' as const,
      at: 1.4,
      length: 0.3,
      loop: false,
      gain: 1,
      fadeIn: 0,
      fadeOut: 0,
    };
    await mixPcm(
      [
        { clip: music, file: source },
        { clip: voice, file: voiceFile },
      ],
      3,
      output,
    );
    const data = readFileSync(output);
    const sample = (index: number) => data.readFloatLE(index * 8);
    expect(Math.abs(sample(48000) - sample(47999))).toBeLessThan(0.002);
    expect(Math.abs(sample(47999) - sample(47998))).toBeLessThan(0.002);
    expect(sample(72000)).toBeLessThan(0.15);
    expect(sample(58560)).toBeGreaterThan(0.23);
    expect(duckGain(80640 + 11520, [{ start: 67200, end: 80640 }])).toBe(1);
    const loop = loopRegion(119000, 120);
    expect(loop.end - loop.origin - loop.overlap).toBe(96000);
    const beatMusic = {
      ...music,
      length: 3.2,
      fadeOut: 0.02,
      asset: { ...music.asset, audio: { bpm: 120 } },
    };
    await mixPcm([{ clip: beatMusic, file: source }], 3.2, output);
    const beatMix = readFileSync(output);
    expect(beatMix.readFloatLE(Math.round(2.97 * MIX_RATE) * 8)).toBeGreaterThan(0.1);
    expect(beatMix.readFloatLE(Math.round(3.05 * MIX_RATE) * 8)).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('adds typed library sounds only at matching effects and limits their density', () => {
  const project = createDemoProject('1:1');
  const music = project.assets[0]!;
  project.assets.push({ ...music, id: 'paper-effect', audio: { sfx: 'paper' } });
  const generated = audioPlan(project).clips.filter(({ kind }) => kind === 'sfx');
  expect(generated.length).toBeGreaterThan(0);
  expect(generated.every(({ asset }) => asset.id === 'paper-effect')).toBe(true);
  expect(generated.every((clip, i) => i === 0 || clip.at - generated[i - 1]!.at >= 0.35)).toBe(
    true,
  );
});

it('sums all four tracks with track/clip gain and a clip fade', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'vox-four-tracks-'));
  try {
    const project = createDemoProject('1:1');
    const asset = project.assets[0]!;
    project.timeline.tracks = (['voice', 'music', 'sfx', 'ambience'] as const).map((kind) => ({
      id: kind,
      kind,
      depth: 0,
      volume: 0.5,
      muted: false,
      clips: [
        {
          id: `clip-${kind}`,
          track: kind,
          assetRef: asset.id,
          start: 0,
          duration: 30,
          transform: { x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 },
          effects: [],
          keyframes: [],
          props: { volume: 0.8, fadeIn: 0.1, fadeOut: 0.1 },
          hidden: false,
          locked: false,
        },
      ],
    }));
    const source = join(dir, 'tone.wav');
    writeFileSync(source, encodeWav(new Float32Array(MIX_RATE * 2).fill(0.25)));
    const output = join(dir, 'mix.raw');
    const plan = audioPlan(project);
    await mixPcm(
      plan.clips.map((clip) => ({ clip, file: source })),
      1,
      output,
    );
    const mixed = readFileSync(output);
    expect(mixed.readFloatLE(0)).toBeCloseTo(0);
    expect(mixed.readFloatLE(24000 * 8)).toBeCloseTo((3 + 0.28) * 0.25 * 0.5 * 0.8, 4);
    expect(mixed.readFloatLE(47999 * 8)).toBeCloseTo(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
