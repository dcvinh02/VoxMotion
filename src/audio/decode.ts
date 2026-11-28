import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { RenderInternals } from '@remotion/renderer';

const FORMATS: Record<string, string> = {
  '.wav': 'wav',
  '.mp3': 'mp3',
  '.ogg': 'ogg',
  '.flac': 'flac',
  '.m4a': 'mov',
  '.aac': 'aac',
};
export async function audioPreview(
  file: string,
  binariesDirectory: string | null,
  seconds = 16,
  sampleRate = 8000,
): Promise<Buffer> {
  const format = FORMATS[extname(file).toLowerCase()];
  if (!format) throw new Error('Unsupported audio source');
  const folder = mkdtempSync(join(tmpdir(), 'vox-library-audio-'));
  try {
    const wave = join(folder, 'sample.wav');
    await RenderInternals.callFf({
      bin: 'ffmpeg',
      args: [
        '-v',
        'error',
        '-protocol_whitelist',
        'file,pipe',
        '-xerror',
        '-f',
        format,
        '-i',
        file,
        '-vn',
        '-t',
        String(seconds),
        '-ar',
        String(sampleRate),
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        '-y',
        wave,
      ],
      indent: false,
      logLevel: 'error',
      binariesDirectory,
      cancelSignal: undefined,
    });
    return readFileSync(wave);
  } finally {
    rmSync(folder, { force: true, recursive: true });
  }
}

export async function audioDuration(file: string, binariesDirectory: string | null) {
  const { stdout } = await RenderInternals.callFf({
    bin: 'ffprobe',
    args: [
      '-v',
      'error',
      '-f',
      FORMATS[extname(file).toLowerCase()]!,
      '-protocol_whitelist',
      'file,pipe',
      '-show_entries',
      'format=duration',
      '-of',
      'default=nw=1:nk=1',
      file,
    ],
    binariesDirectory,
    indent: false,
    logLevel: 'error',
    cancelSignal: undefined,
  });
  const duration = Number(stdout);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Audio duration unavailable');
  return duration;
}
