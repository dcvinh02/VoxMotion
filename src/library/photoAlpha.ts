import { PNG } from 'pngjs';

export function encodePhotoAlpha(
  side: number,
  originalWidth: number,
  originalHeight: number,
  alpha: (index: number) => number,
) {
  const scale = 96 / Math.max(originalWidth, originalHeight);
  const width = Math.max(1, Math.round(originalWidth * scale));
  const height = Math.max(1, Math.round(originalHeight * scale));
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const source = Math.floor((y * side) / height) * side + Math.floor((x * side) / width);
      png.data[4 * (y * width + x) + 3] = alpha(source);
    }
  return PNG.sync.write(png).toString('base64');
}
