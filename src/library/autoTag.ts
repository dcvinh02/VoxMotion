import type { ImportItem } from '@core/libraryImport';
import { encodePhotoAlpha } from './photoAlpha';
import { readWavInfo } from '../audio/wav';

export type Pixels = {
  width: number;
  height: number;
  size: number;
  rgba: number[];
  detail?: { size: number; rgba: number[] };
};
export const VISUALS = [
  { slug: 'objects', vi: 'ảnh chụp', en: 'photograph', vector: [0, 0.85, 0.55, 0, 0, 0] },
  { slug: 'objects', vi: 'minh họa', en: 'illustration', vector: [0.4, 0.32, 0.5, 0, 1, 0] },
  { slug: 'backgrounds', vi: 'nền', en: 'background', vector: [0, 0.35, 0.07, 1, 0, 0] },
  { slug: 'symbols', vi: 'biểu tượng', en: 'icon', vector: [0.55, 0.08, 0.28, 0, 0.5, 1] },
] as const;

export function tagImage(
  pixels: Pixels,
  vectorImage: boolean,
  parts: number,
  removeBackground: boolean,
): {
  slug: string;
  confidence: number;
  labels: ImportItem['edit']['labels'];
  analysis: NonNullable<ImportItem['analysis']>;
} {
  const { rgba, width, height, size } = pixels;
  const colors = new Map<number, number>();
  let transparent = 0;
  let edge = 0;
  const distance = (a: number, b: number) =>
    Math.hypot(rgba[a]! - rgba[b]!, rgba[a + 1]! - rgba[b + 1]!, rgba[a + 2]! - rgba[b + 2]!);
  for (let i = 0; i < size * size; i++) {
    const offset = 4 * i;
    if (rgba[offset + 3]! < 128) {
      transparent++;
      continue;
    }
    const key =
      ((rgba[offset]! >> 5) << 6) | ((rgba[offset + 1]! >> 5) << 3) | (rgba[offset + 2]! >> 5);
    colors.set(key, (colors.get(key) ?? 0) + 1);
    if (i % size && distance(offset, offset - 4) > 30) edge++;
  }
  const visual = [
    transparent / (size * size),
    Math.min(1, colors.size / 125),
    Math.min(1, (edge / (size * size)) * 2),
    Math.min(1, Math.max(0, (width / height - 1) / 0.75)),
    Number(vectorImage),
    Number(parts <= 2 && colors.size < 18 && (vectorImage || transparent > size * size * 0.15)),
  ];
  const scored = VISUALS.map((label) => ({
    label,
    distance: label.vector.reduce<number>((sum, value, i) => sum + (value - visual[i]!) ** 2, 0),
  })).sort((a, b) => a.distance - b.distance);
  const best = scored[0]!;
  const confidence = Math.min(0.96, 0.51 + (scored[1]!.distance - best.distance) * 0.4);
  const [color = 0] = [...colors].sort((a, b) => b[1] - a[1])[0] ?? [];
  const dominant =
    '#' +
    [color >> 6, (color >> 3) & 7, color & 7]
      .map((c) => (c * 32 + 16).toString(16).padStart(2, '0'))
      .join('');
  let mask: string | undefined;
  if (removeBackground && best.label.en === 'photograph') {
    // shortcut: conservative flat-background segmentation, replace when a local segmentation model is available.
    const queue: number[] = [];
    const background = new Set<number>();
    const corners = [0, size - 1, size * (size - 1), size * size - 1];
    if (corners.every((i) => distance(i * 4, 0) < 32)) {
      const visit = (i: number) => {
        if (!background.has(i) && distance(i * 4, 0) < 37) {
          background.add(i);
          queue.push(i);
        }
      };
      corners.forEach(visit);
      for (let j = 0; j < queue.length; j++) {
        const i = queue[j]!;
        if (i % size) visit(i - 1);
        if (i % size < size - 1) visit(i + 1);
        if (i >= size) visit(i - size);
        if (i < size * (size - 1)) visit(i + size);
      }
      const ratio = background.size / (size * size);
      if (ratio >= 0.2 && ratio <= 0.85 && confidence >= 0.58) {
        mask = encodePhotoAlpha(size, width, height, (i) => (background.has(i) ? 0 : 255));
      }
    }
  }
  return {
    slug: best.label.slug,
    confidence,
    labels: { vi: [best.label.vi], en: [best.label.en] },
    analysis: {
      width,
      height,
      transparency: visual[0]!,
      dominant,
      visual: best.label.en,
      photoStyle: mask ? ('cutout' as const) : ('pasted' as const),
      mask,
      maskAttempted: removeBackground && !vectorImage,
    },
  };
}

export function tagAudio(
  wav: Buffer,
  duration: number,
): {
  kind: 'music' | 'sfx' | 'ambience' | 'voice';
  slug?: string;
  confidence: number;
  labels: ImportItem['edit']['labels'];
  audio: NonNullable<ImportItem['audio']>;
} {
  const info = readWavInfo(wav);
  let offset = 12;
  while (offset + 8 < wav.length && wav.toString('ascii', offset, offset + 4) !== 'data')
    offset += 8 + wav.readUInt32LE(offset + 4) + (wav.readUInt32LE(offset + 4) % 2);
  const sampleRate = info.sampleRate;
  const hop = Math.round(sampleRate / 50);
  const amplitudes: number[] = [];
  let squares = 0;
  let difference = 0;
  let last = 0;
  for (let i = offset + 8, n = 0; i + 1 < wav.length; i += 2, n++) {
    const sample = wav.readInt16LE(i) / 32768;
    squares += sample * sample;
    difference += (sample - last) ** 2;
    last = sample;
    if ((n + 1) % hop === 0) {
      amplitudes.push(Math.sqrt(squares / hop));
      squares = 0;
    }
  }
  const peak = Math.max(0, ...amplitudes);
  const mean = amplitudes.reduce((sum, value) => sum + value, 0) / Math.max(1, amplitudes.length);
  const active =
    amplitudes.filter((value) => value > Math.max(0.002, peak * 0.19)).length /
    Math.max(1, amplitudes.length);
  const onsets = amplitudes.map((value, i) => Math.max(0, value - (amplitudes[i - 1] ?? value)));
  let bpm: number | undefined;
  let rhythm = 0;
  for (let lag = 15; lag <= 50; lag++) {
    if (onsets.length < lag * 4) continue;
    let dot = 0,
      a = 0,
      b = 0;
    for (let i = lag; i < onsets.length; i++) {
      const x = onsets[i]!,
        y = onsets[i - lag]!;
      dot += x * y;
      a += x * x;
      b += y * y;
    }
    const score = dot / Math.max(1e-9, Math.sqrt(a * b));
    if (score > rhythm + 0.015) {
      rhythm = score;
      bpm = Math.round(3000 / lag);
    }
  }
  if (rhythm < 0.48 || peak < 0.008 || peak / Math.max(0.001, mean) < 1.18) bpm = undefined;
  const brightness =
    difference / Math.max(1, (wav.length - offset) / 2) / Math.max(1e-9, info.rms ** 2);
  const kind =
    duration < 1.8
      ? 'sfx'
      : bpm
        ? 'music'
        : active < 0.77 && brightness < 0.48
          ? 'voice'
          : active < 0.16
            ? 'sfx'
            : 'ambience';
  const mood = kind === 'music' ? (bpm! >= 115 ? 'upbeat' : 'calm') : undefined;
  const slug =
    kind === 'sfx' ? (duration < 0.25 ? 'click' : brightness > 0.8 ? 'whoosh' : 'impact') : mood;
  const looping =
    (kind === 'music' || kind === 'ambience') &&
    mean > 0 &&
    Math.abs((amplitudes[0] ?? 0) - (amplitudes.at(-1) ?? 0)) < mean * 0.35;
  const vi = {
    sfx: 'hiệu ứng âm thanh',
    music: 'nhạc nền',
    ambience: 'âm thanh môi trường',
    voice: 'giọng nói',
  }[kind];
  return {
    kind,
    slug,
    confidence:
      kind === 'music' ? Math.min(0.96, 0.55 + rhythm * 0.4) : duration < 1.8 ? 0.89 : 0.68,
    labels: { vi: [vi], en: [kind, ...(slug ? [slug] : [])] },
    audio: {
      duration,
      bpm,
      looping,
      loudness: Number((20 * Math.log10(Math.max(0.00001, info.rms))).toFixed(1)),
      mood,
      brightness,
    },
  };
}
