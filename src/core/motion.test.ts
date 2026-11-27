import { describe, expect, it } from 'vitest';
import {
  clipMotion,
  defaultBreathing,
  entranceDelays,
  evaluateMotion,
  motionName,
  motionParam,
  MOTIONS,
  type MotionName,
  type MotionTransform,
} from './motion';
import { createDemoProject } from './project/demo';
import { migrateProject } from './project/migrate';
import type { Clip } from './project/schema';

const landmarks = {
  fadeIn: [{ opacity: 0 }, { opacity: 1 }],
  slideIn: [
    { x: -0.14, opacity: 0 },
    { x: 0, opacity: 1 },
  ],
  popIn: [
    { scale: 0.8, opacity: 0 },
    { scale: 1, opacity: 1 },
  ],
  fadeOut: [{ opacity: 1 }, { opacity: 0 }],
  slideOut: [
    { x: 0, opacity: 1 },
    { x: 0.14, opacity: 0 },
  ],
  breathe: [{ scale: 1 }, { scale: 1 }],
  sway: [{ rotate: 0 }, { rotate: 0 }],
  float: [{ y: 0 }, { y: 0 }],
  pulse: [{ scale: 1 }, { scale: 1 }],
  cameraZoom: [{ scale: 1 }, { scale: 1.18 }],
  cameraPan: [
    { x: 0, y: 0 },
    { x: 0.08, y: 0.03, scale: 1.16 },
  ],
  parallax: [{ x: 0 }, { x: 0.07 }],
  countUp: [{ value: 0 }, { value: 100 }],
  chartGrow: [{ chart: 0 }, { chart: 1 }],
  paperTear: [
    { x: 0, rotate: 0 },
    { x: -1.4, rotate: -6 },
  ],
  pageTurn: [
    { rotateY: 0, opacity: 1 },
    { rotateY: -90, opacity: 0 },
  ],
  paperSlide: [{ x: 0 }, { x: 1.25 }],
  paperFold: [
    { scaleX: 1, rotateY: 0 },
    { scaleX: 0, rotateY: 28 },
  ],
} satisfies Record<MotionName, [Partial<MotionTransform>, Partial<MotionTransform>]>;

describe.each(Object.keys(MOTIONS) as MotionName[])('%s', (name) => {
  const length = motionParam(name, 'frames', 0, undefined);
  const at = (frame: number) => evaluateMotion(name, frame, {}, { duration: length + 1 });

  it('starts and ends at the specified states', () => {
    for (const [frame, expected] of [
      [0, landmarks[name][0]],
      [length, landmarks[name][1]],
    ] as const) {
      for (const [property, value] of Object.entries(expected)) {
        expect(at(frame)[property as keyof MotionTransform]).toBeCloseTo(value, 8);
      }
    }
    expect(at(-100)).toEqual(at(0));
    expect(at(length + 100)).toEqual(at(length));
  });

  it('has bounded velocity and no discontinuity at the clip edges or during motion', () => {
    const samples = Array.from({ length: length * 4 + 5 }, (_, i) => at(i / 4 - 0.5));
    for (const property of Object.keys(samples[0]!) as (keyof MotionTransform)[]) {
      const values = samples.map((sample) => sample[property]!);
      const span = Math.max(...values) - Math.min(...values);
      if (!span) continue;
      const deltas = values.slice(1).map((value, i) => (value - values[i]!) / span);
      // Normalize by travel so the same bounds cover pixels, degrees and counter values.
      expect(Math.max(...deltas.map(Math.abs))).toBeLessThan(0.09);
      expect(
        Math.max(...deltas.slice(1).map((value, i) => Math.abs(value - deltas[i]!))),
      ).toBeLessThan(0.015);
    }
  });

  it('clamps every parameter and replaces nonfinite or nonnumeric input with the default', () => {
    for (const [param, [min, fallback, max]] of Object.entries(MOTIONS[name].ranges)) {
      expect(motionParam(name, param, 0, min - 100)).toBe(min);
      expect(motionParam(name, param, 0, max + 100)).toBe(max);
      expect(motionParam(name, param, 0, NaN)).toBe(fallback);
      expect(motionParam(name, param, 0, '5')).toBe(fallback);
    }
  });
});

it('interpolates sorted effect-specific keyframes with easing and clamps values before interpolation', () => {
  const keyframes: Clip['keyframes'] = [
    { param: 'cameraPan.x', frame: 20, value: 0.9, easing: 'linear' },
    { param: 'cameraPan.x', frame: 0, value: -0.9, easing: 'easeIn' },
    { param: 'cameraZoom.x', frame: 10, value: 0.1, easing: 'linear' },
  ];
  expect(motionParam('cameraPan', 'x', -2, 0, keyframes)).toBe(-0.2);
  expect(motionParam('cameraPan', 'x', 10, 0, keyframes)).toBeCloseTo(-0.1);
  expect(motionParam('cameraPan', 'x', 50, 0, keyframes)).toBe(0.2);
  expect(evaluateMotion('cameraPan', 10, { frames: 20 }, { keyframes }).x).toBeCloseTo(-0.05);
});

it('uses the fixed catalog for old and persisted effects and preserves clip-relative keyframes', () => {
  expect(motionName('paperWipe')).toBe('paperSlide');
  expect(motionName('constructor')).toBeUndefined();
  expect(() => motionParam('cameraPan', 'constructor', 0, undefined)).toThrow(RangeError);
  const project = createDemoProject('9:16');
  const clip = project.timeline.tracks.find((track) => track.kind === 'visual')!.clips[0]!;
  clip.effects = [
    { name: 'countUp', params: { frames: 20 } },
    { name: 'futurePreset', params: {} },
  ];
  clip.keyframes = [{ param: 'countUp.to', frame: 0, value: 80, easing: 'linear' }];
  const restored = migrateProject(JSON.parse(JSON.stringify(project)));
  const restoredClip = restored.timeline.tracks.find((track) => track.id === 'track-visual')!
    .clips[0]!;
  expect(clipMotion(restoredClip, 10).value).toBe(40);
});

it('chooses breathing by part and staggers simultaneous entrances by depth without moving the timeline', () => {
  expect(
    ['leaf', 'part-cloud-2', 'body', 'part-chart-bar-1', 'unknown'].map(defaultBreathing),
  ).toEqual(['sway', 'float', 'breathe', null, 'breathe']);
  const parts = [
    { id: 'front', depth: 5, start: 12, duration: 50 },
    { id: 'short', depth: 3, start: 12, duration: 5 },
    { id: 'back', depth: -2, start: 12, duration: 50 },
    { id: 'later', depth: 5, start: 18, duration: 50 },
  ];
  const delays = entranceDelays(parts, 30);
  expect(Object.fromEntries(delays)).toEqual({ front: 6, short: 1, back: 0, later: 0 });
  const front = { duration: 50, effects: [{ name: 'popIn', params: {} }], keyframes: [] };
  expect(clipMotion(front, 6, delays.get('front')).opacity).toBe(0);
  expect(clipMotion(front, 24, delays.get('front')).opacity).toBe(1);
});
