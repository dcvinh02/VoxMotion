import type { Clip } from './project/schema';

export const MOTION_GROUPS = [
  'enter',
  'exit',
  'breathing',
  'accent',
  'camera',
  'number',
  'chart',
  'transition',
] as const;
type MotionGroup = (typeof MOTION_GROUPS)[number];

/** Offsets are fractions of the viewport. Chart progress and the counter are content channels. */
export interface MotionTransform {
  x: number;
  y: number;
  scale: number;
  scaleX: number;
  rotate: number;
  rotateY: number;
  opacity: number;
  chart: number;
  value?: number;
}

export const NEUTRAL_MOTION: Readonly<MotionTransform> = Object.freeze({
  x: 0,
  y: 0,
  scale: 1,
  scaleX: 1,
  rotate: 0,
  rotateY: 0,
  opacity: 1,
  chart: 1,
});

type Range = readonly [min: number, defaultValue: number, max: number];
type EffectDefinition = {
  group: MotionGroup;
  ranges: Readonly<Record<string, Range>>;
  transform: (progress: number, get: (name: string) => number) => Partial<MotionTransform>;
};

const time = [4, 24, 120] as const;
const cycle = [12, 72, 240] as const;
const distance = [-0.4, 0.14, 0.4] as const;
const smooth = (x: number) => x * x * (3 - 2 * x);
const wave = (x: number) => (1 - Math.cos(x * 2 * Math.PI)) / 2;

export const MOTIONS = {
  fadeIn: { group: 'enter', ranges: { frames: time }, transform: (p) => ({ opacity: smooth(p) }) },
  slideIn: {
    group: 'enter',
    ranges: { frames: time, distance },
    transform: (p, get) => ({ x: -get('distance') * (1 - smooth(p)), opacity: smooth(p) }),
  },
  popIn: {
    group: 'enter',
    ranges: { frames: [4, 18, 120], amount: [0, 0.2, 0.8] },
    transform: (p, get) => ({ scale: 1 - get('amount') * (1 - smooth(p)), opacity: smooth(p) }),
  },
  fadeOut: {
    group: 'exit',
    ranges: { frames: time },
    transform: (p) => ({ opacity: 1 - smooth(p) }),
  },
  slideOut: {
    group: 'exit',
    ranges: { frames: time, distance },
    transform: (p, get) => ({ x: get('distance') * smooth(p), opacity: 1 - smooth(p) }),
  },
  breathe: {
    group: 'breathing',
    ranges: { frames: cycle, amount: [0, 0.035, 0.15] },
    transform: (p, get) => ({ scale: 1 + get('amount') * wave(p) }),
  },
  sway: {
    group: 'breathing',
    ranges: { frames: cycle, amount: [-10, 3, 10] },
    transform: (p, get) => ({ rotate: get('amount') * wave(p) }),
  },
  float: {
    group: 'breathing',
    ranges: { frames: cycle, amount: [-0.08, 0.025, 0.08] },
    transform: (p, get) => ({ y: -get('amount') * wave(p) }),
  },
  pulse: {
    group: 'accent',
    ranges: { frames: [4, 20, 120], amount: [0, 0.12, 0.3] },
    transform: (p, get) => ({ scale: 1 + get('amount') * wave(p) }),
  },
  cameraZoom: {
    group: 'camera',
    ranges: { frames: [4, 48, 240], amount: [-0.25, 0.18, 0.5] },
    transform: (p, get) => {
      const amount = get('amount');
      return { scale: 1 + Math.abs(amount) * (amount < 0 ? 1 - smooth(p) : smooth(p)) };
    },
  },
  cameraPan: {
    group: 'camera',
    ranges: { frames: [4, 48, 240], x: [-0.2, 0.08, 0.2], y: [-0.2, 0.03, 0.2] },
    transform: (p, get) => {
      const x = get('x') * smooth(p);
      const y = get('y') * smooth(p);
      return { x, y, scale: 1 + 2 * Math.max(Math.abs(x), Math.abs(y)) };
    },
  },
  parallax: {
    group: 'camera',
    ranges: { frames: [4, 48, 240], distance, depth: [-1, 0.5, 1] },
    transform: (p, get) => ({ x: get('distance') * get('depth') * smooth(p) }),
  },
  countUp: {
    group: 'number',
    ranges: { frames: [4, 36, 240], from: [-1e9, 0, 1e9], to: [-1e9, 100, 1e9] },
    transform: (p, get) => ({ value: get('from') + (get('to') - get('from')) * smooth(p) }),
  },
  chartGrow: {
    group: 'chart',
    ranges: { frames: [4, 30, 120], amount: [0, 1, 1] },
    transform: (p, get) => ({ chart: 1 - get('amount') * (1 - smooth(p)) }),
  },
  paperTear: {
    group: 'transition',
    ranges: { frames: time, angle: [-12, -6, 0] },
    transform: (p, get) => ({ x: -1.4 * smooth(p), rotate: get('angle') * smooth(p) }),
  },
  pageTurn: {
    group: 'transition',
    ranges: { frames: time, angle: [75, 90, 90] },
    transform: (p, get) => ({ rotateY: -get('angle') * smooth(p), opacity: 1 - smooth(p) ** 4 }),
  },
  paperSlide: {
    group: 'transition',
    ranges: { frames: [4, 12, 120] },
    transform: (p) => ({ x: 1.25 * smooth(p) }),
  },
  paperFold: {
    group: 'transition',
    ranges: { frames: time, angle: [0, 28, 45] },
    transform: (p, get) => ({ scaleX: 1 - smooth(p), rotateY: get('angle') * smooth(p) }),
  },
} satisfies Record<string, EffectDefinition>;

export type MotionName = keyof typeof MOTIONS;
type Effect = Clip['effects'][number];
type Keyframe = Clip['keyframes'][number];

export function motionName(name: string): MotionName | undefined {
  if (name === 'paperWipe') return 'paperSlide';
  return Object.hasOwn(MOTIONS, name) ? (name as MotionName) : undefined;
}

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

export function motionParam(
  name: MotionName,
  param: string,
  frame: number,
  value: unknown,
  keyframes: readonly Keyframe[] = [],
): number {
  const ranges = (MOTIONS[name] as EffectDefinition).ranges;
  if (!Object.hasOwn(ranges, param))
    throw new RangeError(`Unknown motion parameter ${name}.${param}`);
  const [min, fallback, max] = ranges[param]!;
  const bound = (input: unknown) =>
    typeof input === 'number' && Number.isFinite(input) ? clamp(input, min, max) : fallback;
  if (!keyframes.length) return bound(value);
  const keys = new Map<number, Keyframe>();
  for (const key of keyframes) {
    if (`${name}.${param}` === key.param) keys.set(key.frame, key);
  }
  const ordered = [...keys.values()].sort((a, b) => a.frame - b.frame);
  if (!ordered.length) return bound(value);
  const rightIndex = ordered.findIndex((key) => key.frame > frame);
  if (rightIndex < 0) return bound(ordered.at(-1)?.value);
  const right = ordered[rightIndex]!;
  const left = ordered[rightIndex - 1];
  if (!left) return bound(right.value);
  const t = clamp((frame - left.frame) / (right.frame - left.frame));
  const eased = {
    linear: t,
    easeIn: t ** 2,
    easeOut: 1 - (1 - t) ** 2,
    easeInOut: smooth(t),
  }[left.easing];
  return bound(left.value) + (bound(right.value) - bound(left.value)) * eased;
}

export function evaluateMotion(
  name: MotionName,
  frame: number,
  params: Effect['params'] = {},
  options: { duration?: number; delay?: number; keyframes?: readonly Keyframe[] } = {},
): MotionTransform {
  const effect = MOTIONS[name];
  const last = Math.max(0, (options.duration ?? Infinity) - 1);
  const local = clamp(Number.isFinite(frame) ? frame : 0, 0, last);
  const get = (param: string) => motionParam(name, param, local, params[param], options.keyframes);
  const delay = effect.group === 'enter' ? clamp(options.delay ?? 0, 0, Math.max(0, last - 1)) : 0;
  const frames =
    effect.group === 'breathing'
      ? get('frames')
      : Math.min(get('frames'), Math.max(1, last - delay));
  const progress =
    effect.group === 'exit'
      ? (local - (Number.isFinite(last) ? last - frames : 0)) / frames
      : (local - delay) / frames;
  const phase = effect.group === 'breathing' ? progress % 1 : clamp(progress);
  const finalPhase = last === 0 && effect.group !== 'breathing' ? 1 : phase;
  return { ...NEUTRAL_MOTION, ...effect.transform(finalPhase, get) };
}

export function clipMotion(
  clip: Pick<Clip, 'duration' | 'effects' | 'keyframes'>,
  frame: number,
  delay = 0,
): MotionTransform {
  const total = { ...NEUTRAL_MOTION };
  for (const effect of clip.effects) {
    const name = motionName(effect.name);
    if (!name) continue;
    const start = effect.startFrame ?? 0;
    if (frame < start && MOTIONS[name].group !== 'enter') continue;
    const remaining = Math.max(1, clip.duration - start);
    const duration =
      effect.startFrame !== undefined && MOTIONS[name].group === 'exit'
        ? Math.min(
            remaining,
            motionParam(name, 'frames', 0, effect.params.frames, clip.keyframes) + 1,
          )
        : remaining;
    const motion = evaluateMotion(name, frame - start, effect.params, {
      duration,
      delay,
      keyframes: clip.keyframes,
    });
    total.x += motion.x;
    total.y += motion.y;
    total.rotate += motion.rotate;
    total.rotateY += motion.rotateY;
    total.scale *= motion.scale;
    total.scaleX *= motion.scaleX;
    total.opacity *= motion.opacity;
    total.chart *= motion.chart;
    total.value = motion.value ?? total.value;
  }
  return total;
}

const BREATH_BY_PART = {
  base: null,
  body: 'breathe',
  roof: null,
  window: null,
  door: null,
  leaf: 'sway',
  trunk: null,
  wave: 'sway',
  water: 'float',
  sun: 'breathe',
  cloud: 'float',
  smoke: 'float',
  flag: 'sway',
  arm: 'sway',
  head: 'breathe',
  wheel: null,
  screen: null,
  text: null,
  number: null,
  arrow: 'float',
  pin: 'breathe',
  'chart-bar': null,
  highlight: null,
  shadow: null,
  person: 'breathe',
  character: 'breathe',
  object: 'breathe',
  plant: 'sway',
  foliage: 'sway',
  sky: 'float',
  background: null,
  chart: null,
} satisfies Record<string, MotionName | null>;

export function defaultBreathing(part: unknown): MotionName | null {
  const type = typeof part === 'string' ? (/^part-(.+)-\d+$/.exec(part)?.[1] ?? part) : '';
  return Object.hasOwn(BREATH_BY_PART, type)
    ? BREATH_BY_PART[type as keyof typeof BREATH_BY_PART]
    : 'breathe';
}

/** Clips starting together enter from back to front. Existing timeline positions stay authoritative. */
export function entranceDelays(
  parts: readonly { id: string; start: number; depth: number; duration: number }[],
  fps: number,
): Map<string, number> {
  const depthsByStart = new Map<number, Set<number>>();
  for (const { start, depth } of parts) {
    const depths = depthsByStart.get(start) ?? new Set<number>();
    depths.add(depth);
    depthsByStart.set(start, depths);
  }
  const order = new Map(
    [...depthsByStart].map(([start, depths]) => [start, [...depths].sort((a, b) => a - b)]),
  );
  const interval = Math.max(1, Math.round(fps * 0.1));
  return new Map(
    parts.map(({ id, start, depth, duration }) => [
      id,
      Math.min(order.get(start)!.indexOf(depth) * interval, Math.floor((duration - 1) / 4)),
    ]),
  );
}
