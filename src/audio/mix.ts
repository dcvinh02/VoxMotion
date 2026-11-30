import { closeSync, openSync, readSync, statSync, writeSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import type { audioPlan } from '../core/project/audio';

export const MIX_RATE = 48_000;
const BLOCK = 4096;
const frame = (seconds: number) => Math.round(seconds * MIX_RATE);

type Clip = ReturnType<typeof audioPlan>['clips'][number];

export function loopRegion(length: number, bpm?: number, beatOffset = 0) {
  const beat = bpm ? frame(60 / bpm) : 0;
  const start = beat ? Math.min(length - 1, frame(beatOffset)) : 0;
  const desired = frame(0.025);
  const beats = beat ? Math.floor((length - start - desired) / beat) : 0;
  if (beats) return { origin: start, end: start + beat * beats + desired, overlap: desired, beat };
  return { origin: 0, end: length, overlap: Math.min(desired, Math.floor(length / 4)), beat: 0 };
}

export function duckGain(
  sample: number,
  regions: readonly { start: number; end: number }[],
  amount = 0.72,
): number {
  let factor = 1;
  for (const { start, end } of regions) {
    if (sample < start - 3840 || sample >= end + 11520) continue;
    const level =
      sample < start
        ? (sample - (start - 3840)) / 3840
        : sample < end
          ? 1
          : 1 - (sample - end) / 11520;
    factor = Math.min(factor, 1 - level * amount);
  }
  return factor;
}

/** Stereo float PCM keeps headroom until the mastering stage. Read two pages per source for crossfades. */
export async function mixPcm(
  inputs: readonly { clip: Clip; file: string }[],
  duration: number,
  output: string,
  signal?: AbortSignal,
  ducking = 0.72,
) {
  const descriptors: number[] = [];
  try {
    const outputFd = openSync(output, 'w');
    descriptors.push(outputFd);
    const sources = inputs.flatMap(({ clip, file }) => {
      const fd = openSync(file, 'r');
      descriptors.push(fd);
      const limit = statSync(file).size;
      const header = Buffer.alloc(8);
      let data = 12;
      for (; data + 8 <= limit;) {
        readSync(fd, header, 0, 8, data);
        const size = header.readUInt32LE(4);
        data += 8;
        if (header.toString('ascii', 0, 4) === 'data') break;
        data += size + (size % 2);
      }
      const available = Math.floor(Math.min(limit - data, header.readUInt32LE(4)) / 4);
      if (available <= 0) return [];
      const pages = [Buffer.alloc(BLOCK * 4), Buffer.alloc(BLOCK * 4)];
      const indices = [-1, -1];
      let next = 0;
      const read = (at: number, channel: number) => {
        if (at < 0 || at >= available) return 0;
        const index = Math.floor(at / BLOCK);
        let slot = indices.indexOf(index);
        if (slot < 0) {
          slot = next;
          next = 1 - next;
          readSync(fd, pages[slot]!, 0, BLOCK * 4, data + index * BLOCK * 4);
          indices[slot] = index;
        }
        const value = pages[slot]!.readInt16LE(((at % BLOCK) * 2 + channel) * 2) / 32768;
        return Number.isFinite(value) ? value : 0;
      };
      const bpm = clip.asset.audio?.bpm;
      const beat = bpm ? frame(60 / bpm) : 0;
      const offset = frame((clip.asset.audio?.beatOffset ?? 0) - clip.trim);
      const aligned = beat && offset < 0 ? ((offset % beat) + beat) % beat : Math.max(0, offset);
      const loop = loopRegion(available, bpm, aligned / MIX_RATE);
      const planned = clip.loop ? frame(clip.length) : Math.min(frame(clip.length), available);
      const lastBeat = beat ? aligned + Math.floor((planned - aligned) / beat) * beat : 0;
      const length =
        clip.kind === 'music' && beat && lastBeat >= aligned + beat ? lastBeat : planned;
      const fadeIn = Math.min(frame(clip.fadeIn), length / 2);
      const fadeOut = Math.min(frame(clip.fadeOut), length / 2);
      return [
        {
          clip,
          read,
          loop,
          length,
          start: frame(clip.at),
          fadeIn,
          fadeOut,
        },
      ];
    });
    const voices: { start: number; end: number }[] = [];
    for (const { clip, read, start, length } of sources) {
      if (clip.kind !== 'voice') continue;
      let region: { start: number; end: number } | undefined;
      for (let local = 0; local < length; local += 960) {
        signal?.throwIfAborted();
        const end = Math.min(length, local + 960);
        let sum = 0;
        for (let sample = local; sample < end; sample += 4)
          sum += read(sample, 0) ** 2 + read(sample, 1) ** 2;
        const audible = (sum / (2 * Math.ceil((end - local) / 4))) * clip.gain ** 2 >= 0.012 ** 2;
        if (audible) {
          if (!region) {
            region = { start: start + local, end: start + end };
            voices.push(region);
          } else region.end = start + end;
        } else region = undefined;
        if (local % 48000 === 0) await setImmediate();
      }
    }
    const total = frame(duration);
    const buffer = Buffer.alloc(BLOCK * 8);
    for (let offset = 0; offset < total; offset += BLOCK) {
      signal?.throwIfAborted();
      const count = Math.min(BLOCK, total - offset);
      buffer.fill(0);
      const relevant = voices.filter(
        ({ start, end }) => start - 3840 < offset + count && end + 11520 > offset,
      );
      for (const { clip, read, loop, start, length, fadeIn, fadeOut } of sources) {
        const from = Math.max(offset, start);
        const to = Math.min(offset + count, start + length);
        for (let sample = from; sample < to; sample++) {
          const local = sample - start;
          const { origin, end, overlap } = loop;
          let position = local;
          if (clip.loop && local >= end)
            position = origin + overlap + ((local - end) % (end - origin - overlap));
          const blend =
            clip.loop && overlap && position >= end - overlap
              ? (position - (end - overlap)) / overlap
              : 0;
          const gain =
            clip.gain *
            Math.min(1, fadeIn ? local / fadeIn : 1, fadeOut ? (length - 1 - local) / fadeOut : 1) *
            (clip.kind === 'music' ? duckGain(sample, relevant, ducking) : 1);
          for (const channel of [0, 1]) {
            const amp =
              read(position, channel) * (1 - blend) +
              (blend ? read(origin + position - (end - overlap), channel) * blend : 0);
            const index = ((sample - offset) * 2 + channel) * 4;
            buffer.writeFloatLE(buffer.readFloatLE(index) + amp * gain, index);
          }
        }
      }
      writeSync(outputFd, buffer, 0, count * 8);
      if (offset % (BLOCK * 8) === 0) await setImmediate();
    }
  } finally {
    descriptors.forEach((fd) => closeSync(fd));
  }
}
