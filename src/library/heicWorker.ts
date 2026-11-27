import { readFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { PNG } from 'pngjs';

void import('@ohah/heic')
  .then(({ decodeHeic }) => {
    const image = decodeHeic(readFileSync(workerData as string), { maxPixels: 50_000_000 });
    const scale = Math.min(1, 512 / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const png = new PNG({ width, height });
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const from =
          4 *
          (Math.floor((y * image.height) / height) * image.width +
            Math.floor((x * image.width) / width));
        png.data.set(image.data.subarray(from, from + 4), 4 * (y * width + x));
      }
    }
    parentPort!.postMessage({ png: PNG.sync.write(png), width: image.width, height: image.height });
  })
  .catch((error: unknown) => {
    process.nextTick(() => {
      throw error;
    });
  });
