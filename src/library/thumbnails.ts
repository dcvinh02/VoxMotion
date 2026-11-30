import { BrowserWindow, nativeImage } from 'electron';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { extname, join } from 'node:path';
import { audioPreview } from '../audio/decode';
import { VI_FONT_SAMPLE, FONT_ID, textStyleSchema } from '@core/textStyles';
import type { LibraryAsset } from '@core/library';
import { listTypography, readFont } from '../main/typographyLibrary';
import type { LibraryStore } from './store';

const MIMES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};
import { isImportAudio } from '@core/libraryImport';
import { type Pixels } from './autoTag';
import { onlyBackground } from './thumbnailCheck';
const escape = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function inline(file: string) {
  const mime = MIMES[extname(file).toLowerCase()];
  if (!mime || statSync(file).size > 32 * 1024 * 1024)
    throw new Error('Unsupported thumbnail source');
  return `data:${mime};base64,${readFileSync(file).toString('base64')}`;
}

export function waveform(wav: Buffer, bins = 54): number[] {
  for (let offset = 12; offset + 8 <= wav.length;) {
    const size = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (wav.toString('ascii', offset, offset + 4) === 'data') {
      const samples = Math.floor(Math.min(size, wav.length - start) / 2);
      if (!samples) throw new Error('Audio preview is empty');
      return Array.from({ length: bins }, (_, i) => {
        let peak = 0;
        for (
          let j = Math.floor((i * samples) / bins);
          j < ((i + 1) * samples) / bins && j < samples;
          j++
        )
          peak = Math.max(peak, Math.abs(wav.readInt16LE(start + j * 2)) / 32768);
        return peak;
      });
    }
    offset = start + size + (size % 2);
  }
  throw new Error('Audio preview is empty');
}

async function thumbnailMarkup(
  file: string,
  kind: LibraryAsset['kind'],
  dataDir: string,
  binaries: string | null,
) {
  if (isImportAudio(kind)) {
    const bars = waveform(await audioPreview(file, binaries));
    const path = bars
      .map((height, i) => {
        const half = Math.max(1, Math.round(height * 56));
        return `M${14 + i * 4} ${78 - half}v${half * 2}`;
      })
      .join('');
    return `<svg viewBox="0 0 240 156" width="240" height="156" aria-hidden="true"><path d="${path}" stroke="#87533c" stroke-width="2" stroke-linecap="round"/></svg>`;
  }
  if (kind === 'font') {
    return `<style>@font-face{font-family:Preview;src:url("${inline(file)}")}</style><article style="font-family:Preview,sans-serif">${escape(VI_FONT_SAMPLE)}</article>`;
  }
  if (kind === 'text-style') {
    const style = textStyleSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
    let font = '';
    if (FONT_ID.test(style.font)) {
      try {
        const extension = listTypography(dataDir).fonts.find(({ id }) => id === style.font)?.file;
        const mime = extension && MIMES[extname(extension).toLowerCase()];
        if (mime)
          font = `<style>@font-face{font-family:Preview;src:url("data:${mime};base64,${readFont(dataDir, style.font)}")}</style>`;
      } catch {
        // The fallback also previews styles from packages whose fonts are still staged.
      }
    }
    const surface = style.surface;
    const paper = surface === 'plain' || surface === 'outline' ? 'transparent' : style.paper;
    const effect =
      surface === 'outline'
        ? `-webkit-text-stroke:1px ${style.paper};paint-order:stroke fill`
        : surface === 'stamp'
          ? 'border:2px dashed currentColor;transform:rotate(-4deg)'
          : surface === 'torn'
            ? 'clip-path:polygon(0 5%,12% 1%,24% 5%,53% 1%,77% 6%,100% 0%,98% 95%,71% 99%,58% 95%,30% 100%,1% 96%)'
            : style.lettering === 'shadow'
              ? 'text-shadow:2px 2px #0004'
              : '';
    return `${font}<article style="color:${style.ink};background:${paper};font-family:${font ? 'Preview,' : ''}sans-serif;${effect}">${escape(style.name)}<small>${escape(VI_FONT_SAMPLE)}</small></article>`;
  }
  if (extname(file).toLowerCase() === '.heic') {
    const worker = new Worker(join(__dirname, 'heicWorker.js'), { workerData: file });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const decoded = await new Promise<{ png: Uint8Array; width: number; height: number }>(
      (resolve, reject) => {
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.once('exit', () => reject(new Error('HEIC decoder exited without an image')));
        timer = setTimeout(() => reject(new Error('HEIC conversion timed out')), 30000);
      },
    ).finally(() => {
      clearTimeout(timer);
      void worker.terminate();
    });
    return `<img alt="" data-width="${decoded.width}" data-height="${decoded.height}" src="data:image/png;base64,${Buffer.from(decoded.png).toString('base64')}"><span class="grain"></span>`;
  }
  return `${rasterImage(file) ?? `<img alt="" src="${inline(file)}">`}<span class="grain"></span>`;
}

/** Longest side of the copy that is painted into the 240×156 thumbnail. */
const THUMBNAIL_SOURCE_SIZE = 640;

/**
 * PNG/JPEG sources are scaled down before they are inlined. Inlining a multi-megabyte original
 * made the hidden window capture before the image was painted, which left blank thumbnails.
 * The original size travels in data-width/data-height so image analysis is unchanged.
 */
function rasterImage(file: string): string | null {
  if (!['.png', '.jpg', '.jpeg'].includes(extname(file).toLowerCase())) return null;
  const image = nativeImage.createFromPath(file);
  if (image.isEmpty()) return null;
  const { width, height } = image.getSize();
  const scale = Math.min(1, THUMBNAIL_SOURCE_SIZE / Math.max(width, height));
  const small =
    scale < 1
      ? image.resize({
          width: Math.max(1, Math.round(width * scale)),
          height: Math.max(1, Math.round(height * scale)),
          quality: 'best',
        })
      : image;
  return `<img alt="" data-width="${width}" data-height="${height}" src="data:image/png;base64,${small.toPNG().toString('base64')}">`;
}

export async function captureThumbnail(
  file: string,
  kind: LibraryAsset['kind'],
  dataDir: string,
  binaries: string | null,
  inspect?: (pixels: Pixels) => void,
  maskDetail = false,
): Promise<Buffer> {
  const markup = await thumbnailMarkup(file, kind, dataDir, binaries);
  const window = new BrowserWindow({
    width: 240,
    height: 156,
    useContentSize: true,
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  try {
    const shell = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">
    <style>html,body{margin:0;width:100%;height:100%;overflow:hidden}body{display:grid;place-items:center;background:#f1dfbf}
    img{max-width:218px;max-height:134px;object-fit:contain;filter:drop-shadow(2px 4px 3px #60462855)}
    article{text-align:center;font:700 17px/1.32 sans-serif;color:#38291f;padding:10px;width:84%;overflow-wrap:anywhere;box-sizing:border-box;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:5;overflow:hidden}
    small{display:block;font-size:13px}.grain{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(126deg,transparent 0 3px,#51371e08 4px 5px)}</style>`;
    await window.loadURL('data:text/html,' + encodeURIComponent(shell));
    await window.webContents.executeJavaScript(`(async () => {
      document.body.innerHTML = ${JSON.stringify(markup)};
      await Promise.all([...document.images].map(img => img.decode()));
      await document.fonts.ready;
      // Two frames: the first schedules the paint of the decoded image, the second has it on screen.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    })()`);
    if (inspect && ['image', 'map', 'svg'].includes(kind)) {
      const pixels = await window.webContents.executeJavaScript(`(() => {
        const img = document.images[0];
        const canvas = document.createElement('canvas');
        const read = (size) => {
          canvas.width = canvas.height = size;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, size, size);
          return { size, rgba: Array.from(ctx.getImageData(0, 0, size, size).data) };
        };
        return { ...read(64), width: Number(img.dataset.width) || img.naturalWidth,
          height: Number(img.dataset.height) || img.naturalHeight, detail: ${maskDetail && kind !== 'svg'} ? read(256) : undefined };
      })()`);
      inspect(pixels);
    }
    // A hidden window can still be captured before the compositor has painted the content,
    // which yields only the background. Every kind draws something (picture, waveform, text),
    // so a background-only capture is retried.
    for (let attempt = 0; ; attempt++) {
      const image = await window.webContents.capturePage(
        { x: 0, y: 0, width: 240, height: 156 },
        { stayHidden: true },
      );
      if (image.isEmpty()) throw new Error('Thumbnail capture failed');
      if (attempt >= 3 || !onlyBackground(image.toBitmap())) return image.toPNG();
      await new Promise((resolve) => setTimeout(resolve, 120 * (attempt + 1)));
    }
  } finally {
    window.destroy();
  }
}

export async function makeThumbnail(store: LibraryStore, id: number, binaries: string | null) {
  const asset = store.get(id);
  const png = await captureThumbnail(
    store.file(asset.path),
    asset.kind,
    join(store.root, '..'),
    binaries,
  );
  const relative = `thumbnails/asset-${id}.png`;
  writeFileSync(join(store.root, relative), png);
  store.setThumbnail(id, relative);
  return png.toString('base64');
}
