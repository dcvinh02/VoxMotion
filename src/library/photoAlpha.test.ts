import { PNG } from 'pngjs';
import { expect, it } from 'vitest';
import { alphaMask } from './recognitionModels';

it('keeps the photo aspect ratio and rejects ambiguous foreground predictions', () => {
  const mask = new Float32Array(100).fill(0.07);
  for (let y = 2; y <= 7; y++) mask.fill(0.96, y * 10 + 2, y * 10 + 8);
  const png = PNG.sync.read(Buffer.from(alphaMask(mask, 10, 2000, 1000)!, 'base64'));
  expect([png.width, png.height]).toEqual([96, 48]);
  expect(png.data[3]).toBe(0);
  expect(png.data[(24 * 96 + 48) * 4 + 3]).toBe(255);
  expect(alphaMask(new Float32Array(100).fill(0.5), 10, 1, 1)).toBeUndefined();
  expect(alphaMask(new Float32Array(100).fill(1), 10, 1, 1)).toBeUndefined();
});
