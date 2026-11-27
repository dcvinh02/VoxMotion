import { RenderInternals, getVideoMetadata } from '@remotion/renderer';

export interface StreamInfo {
  codec_type: 'video' | 'audio';
  codec_name: string;
  width?: number;
  height?: number;
  sample_rate?: string;
  channels?: number;
  duration?: string;
  nb_frames?: string;
  r_frame_rate?: string;
}

/** Reads streams with the FFprobe that ships with Remotion (no system FFmpeg needed). */
export async function probe(file: string, binariesDirectory: string | null = null) {
  const result = await RenderInternals.callFf({
    bin: 'ffprobe',
    args: ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file],
    indent: false,
    logLevel: 'error',
    binariesDirectory,
    cancelSignal: undefined,
  });
  const json = JSON.parse(result.stdout) as { streams: StreamInfo[]; format: { duration: string } };
  const meta = await getVideoMetadata(file, { logLevel: 'error', binariesDirectory });
  return { ...json, meta };
}

/** Decodes the audio track to a WAV file (for duration and level checks). */
export async function extractWav(
  file: string,
  wav: string,
  binariesDirectory: string | null = null,
) {
  await RenderInternals.callFf({
    bin: 'ffmpeg',
    args: [
      '-v',
      'error',
      '-y',
      '-i',
      file,
      '-vn',
      '-ac',
      '2',
      '-ar',
      '48000',
      '-c:a',
      'pcm_s16le',
      wav,
    ],
    indent: false,
    logLevel: 'error',
    binariesDirectory,
    cancelSignal: undefined,
  });
}
