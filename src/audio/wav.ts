/**
 * Small, dependency-free audio helpers. The demo music is generated in code, so the engine can be
 * tested without shipping any third-party audio.
 */

export interface WavOptions {
  sampleRate?: number;
  channels?: 1 | 2;
}

/** Encodes float samples (-1…1, interleaved when stereo) as 16-bit PCM WAV. */
export function encodeWav(
  samples: Float32Array,
  { sampleRate = 48_000, channels = 2 }: WavOptions = {},
): Buffer {
  const dataBytes = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataBytes);
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * channels * 2, 28);
  buffer.writeUInt16LE(channels * 2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    buffer.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return buffer;
}

export interface WavInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  durationSec: number;
  /** Root-mean-square level of the whole file (0 = silence). */
  rms: number;
}

/** Reads the format and level of a 16-bit PCM WAV, walking its chunks (FFmpeg adds LIST chunks). */
export function readWavInfo(buffer: Buffer): WavInfo {
  if (
    buffer.length < 12 ||
    buffer.toString('ascii', 0, 4) !== 'RIFF' ||
    buffer.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    throw new Error('Not a WAV file');
  }
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataStart = -1;
  let dataBytes = 0;
  for (let pos = 12; pos + 8 <= buffer.length;) {
    const id = buffer.toString('ascii', pos, pos + 4);
    const size = buffer.readUInt32LE(pos + 4);
    if (id === 'fmt ') {
      channels = buffer.readUInt16LE(pos + 10);
      sampleRate = buffer.readUInt32LE(pos + 12);
      bitsPerSample = buffer.readUInt16LE(pos + 22);
    } else if (id === 'data') {
      dataStart = pos + 8;
      dataBytes = Math.min(size, buffer.length - dataStart);
      break;
    }
    pos += 8 + size + (size % 2);
  }
  if (dataStart < 0 || !channels || !sampleRate) throw new Error('WAV file has no audio data');
  if (bitsPerSample !== 16) throw new Error(`Unsupported WAV: ${bitsPerSample}-bit`);
  const count = Math.floor(dataBytes / 2);
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const v = buffer.readInt16LE(dataStart + i * 2) / 32768;
    sum += v * v;
  }
  return {
    sampleRate,
    channels,
    bitsPerSample,
    durationSec: count / channels / sampleRate,
    rms: Math.sqrt(sum / Math.max(1, count)),
  };
}

const NOTE = (semitonesFromA4: number) => 440 * 2 ** (semitonesFromA4 / 12);

/**
 * A calm, looping paper-pop tune: soft plucked arpeggio over a bass note, gentle fade in/out.
 * Deterministic: the same length always gives the same bytes.
 */
export function renderDemoMusic(durationSec: number, sampleRate = 48_000): Buffer {
  const frames = Math.round(durationSec * sampleRate);
  const out = new Float32Array(frames * 2);
  // C major → A minor → F major → G major, one chord per bar of 2 s.
  const chords = [
    [-9, -5, -2, 3],
    [0, -9, -5, 3],
    [-4, 0, 3, 8],
    [-2, 2, 5, 10],
  ];
  const step = 0.25; // seconds per arpeggio note
  for (let i = 0; i < frames; i++) {
    const t = i / sampleRate;
    const chord = chords[Math.floor(t / 2) % chords.length] ?? chords[0]!;
    const noteIndex = Math.floor(t / step);
    const noteT = t - noteIndex * step;
    const pluck = NOTE((chord[noteIndex % chord.length] ?? 0) + 12);
    const bass = NOTE((chord[0] ?? 0) - 12);
    const pluckEnv = Math.exp(-noteT * 9);
    const pluckSample =
      Math.sin(2 * Math.PI * pluck * t) * 0.6 + Math.sin(4 * Math.PI * pluck * t) * 0.15;
    const bassSample = Math.sin(2 * Math.PI * bass * t) * 0.35;
    const fade = Math.min(1, t / 0.5, (durationSec - t) / 0.8);
    const value = (pluckSample * pluckEnv * 0.5 + bassSample * 0.4) * Math.max(0, fade) * 0.6;
    const pan = Math.sin(noteIndex * 1.3) * 0.25;
    out[i * 2] = value * (1 - pan);
    out[i * 2 + 1] = value * (1 + pan);
  }
  return encodeWav(out, { sampleRate, channels: 2 });
}
