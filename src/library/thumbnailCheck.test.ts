import { describe, expect, it } from 'vitest';
import { onlyBackground } from './thumbnailCheck';

const frame = (fill: (i: number) => [number, number, number]) => {
  const pixels = 240 * 156;
  const data = new Uint8Array(pixels * 4);
  for (let i = 0; i < pixels; i++) {
    const [b, g, r] = fill(i);
    data.set([b, g, r, 255], i * 4);
  }
  return data;
};

describe('onlyBackground', () => {
  it('treats the plain background with faint grain as an empty capture', () => {
    expect(onlyBackground(frame((i) => (i % 7 ? [0xbf, 0xdf, 0xf1] : [0xb7, 0xd6, 0xe9])))).toBe(
      true,
    );
  });

  it('accepts a capture with a painted picture', () => {
    expect(
      onlyBackground(
        frame((i) => (i % 240 > 80 && i % 240 < 160 ? [40, 44, 48] : [0xbf, 0xdf, 0xf1])),
      ),
    ).toBe(false);
  });

  it('accepts a thin dark object covering about one percent of the frame', () => {
    expect(
      onlyBackground(
        frame((i) =>
          i % 240 === 120 || i % 240 === 121 || i % 240 === 122 ? [30, 30, 30] : [0xbf, 0xdf, 0xf1],
        ),
      ),
    ).toBe(false);
  });
});
