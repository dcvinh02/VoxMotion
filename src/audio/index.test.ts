import { describe, expect, it } from 'vitest';
import { encodeWav, readWavInfo, renderDemoMusic } from './index';

describe('audio module', () => {
  it('writes a valid 16-bit stereo WAV of the right length that is not silent', () => {
    const wav = renderDemoMusic(10);
    const info = readWavInfo(wav);
    expect(info).toMatchObject({ sampleRate: 48_000, channels: 2, bitsPerSample: 16 });
    expect(info.durationSec).toBeCloseTo(10, 5);
    expect(info.rms).toBeGreaterThan(0.02);
    expect(info.rms).toBeLessThan(0.5);
  });

  it('is deterministic', () => {
    expect(renderDemoMusic(1).equals(renderDemoMusic(1))).toBe(true);
  });

  it('reads files with extra chunks before the audio (as FFmpeg writes them)', () => {
    const plain = renderDemoMusic(1);
    const list = Buffer.alloc(8 + 26);
    list.write('LIST', 0, 'ascii');
    list.writeUInt32LE(26, 4);
    const withList = Buffer.concat([plain.subarray(0, 36), list, plain.subarray(36)]);
    withList.writeUInt32LE(withList.length - 8, 4);
    const info = readWavInfo(withList);
    expect(info.durationSec).toBeCloseTo(1, 5);
    expect(info.rms).toBeCloseTo(readWavInfo(plain).rms, 6);
  });

  it('clamps samples and recognises silence', () => {
    const info = readWavInfo(
      encodeWav(new Float32Array([2, -2, 0, 0]), { channels: 1, sampleRate: 8000 }),
    );
    expect(info.durationSec).toBeCloseTo(4 / 8000);
    expect(readWavInfo(encodeWav(new Float32Array(100))).rms).toBe(0);
    expect(() => readWavInfo(Buffer.from('nope'))).toThrow();
  });
});
