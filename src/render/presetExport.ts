import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  statSync,
  readdirSync,
  lstatSync,
  writeFileSync,
} from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { makeCancelSignal, RenderInternals } from '@remotion/renderer';
import { addBrandBookends } from '@core/brand';
import { exportSize, type ExportPreset } from '@core/project/exportQueue';
import { serializeSubtitles } from '@core/project/subtitles';
import { renderProject, type RenderJob, type RenderResult } from './renderProject';

export async function renderPreset(
  job: RenderJob,
  preset: ExportPreset,
  overwrite: boolean,
  staging?: string,
): Promise<RenderResult> {
  if (
    (preset.format === 'webm' && preset.codec !== 'vp9') ||
    (preset.format === 'mp4' && !['h264', 'h265'].includes(preset.codec)) ||
    (preset.format === 'mov' && preset.codec === 'vp9')
  )
    throw new Error('Codec is incompatible with the export container');
  const { width, height } = exportSize(preset);
  if (['mp4', 'mov', 'webm'].includes(preset.format) && (width % 2 || height % 2))
    throw new Error('Video dimensions must be even');
  const parent = dirname(job.output);
  mkdirSync(parent, { recursive: true });
  if (staging) mkdirSync(staging);
  const work = staging ?? mkdtempSync(join(parent, '.vox-export-'));
  const { cancel, cancelSignal } = makeCancelSignal();
  const abort = () => cancel();
  job.signal?.addEventListener('abort', abort);
  const ff = (bin: 'ffmpeg' | 'ffprobe', args: string[]) =>
    RenderInternals.callFf({
      bin,
      args,
      indent: false,
      logLevel: 'error',
      binariesDirectory: job.binariesDirectory ?? null,
      cancelSignal,
    });
  try {
    const source = join(work, 'source.mp4');
    const project = {
      ...job.project,
      settings: {
        ...job.project.settings,
        format: preset.ratio === 'custom' ? job.project.settings.format : preset.ratio,
        loudness: preset.lufs,
      },
    };
    const renderInput =
      preset.subtitles === 'burn'
        ? project
        : {
            ...project,
            timeline: {
              ...project.timeline,
              tracks: project.timeline.tracks.filter((track) => track.kind !== 'subtitles'),
            },
          };
    const rendered = await renderProject({
      ...job,
      project: renderInput,
      viewport: { width: width + (width % 2), height: height + (height % 2) },
      output: source,
      concurrency: 2,
      onProgress: (progress) =>
        job.onProgress?.({ ...progress, progress: progress.progress * 0.85 }),
    });
    job.signal?.throwIfAborted();
    const target = join(work, preset.format === 'png' ? 'frames' : `result.${preset.format}`);
    if (preset.format === 'png') mkdirSync(target);
    const scale = `scale=${width}:${height}`;
    const encoder = { h264: 'libx264', h265: 'libx265', vp9: 'libvpx-vp9', prores: 'prores_ks' }[
      preset.codec
    ];
    const video =
      preset.format === 'm4a'
        ? ['-vn']
        : [
            '-vf',
            scale,
            '-r',
            String(preset.fps),
            ...(['gif', 'png'].includes(preset.format)
              ? ['-an']
              : [
                  '-c:v',
                  encoder,
                  ...(preset.codec === 'prores'
                    ? ['-profile:v', '2']
                    : preset.videoKbps
                      ? ['-b:v', preset.videoKbps + 'k']
                      : [
                          '-crf',
                          String(preset.quality),
                          ...(preset.codec === 'vp9' ? ['-b:v', '0'] : []),
                        ]),
                  ...(preset.codec === 'prores' ? [] : ['-pix_fmt', 'yuv420p']),
                ]),
          ];
    const audio = ['gif', 'png'].includes(preset.format)
      ? []
      : ['-c:a', preset.format === 'webm' ? 'libopus' : 'aac', '-b:a', preset.audioKbps + 'k'];
    await ff('ffmpeg', [
      '-v',
      'error',
      '-threads',
      '2',
      '-i',
      source,
      ...video,
      ...audio,
      '-t',
      String(rendered.durationInFrames / rendered.fps),
      ...(preset.format === 'm4a' ? ['-f', 'mp4'] : []),
      '-threads',
      '2',
      preset.format === 'png' ? join(target, '%06d.png') : target,
    ]);
    const { stdout } = await ff('ffprobe', [
      '-v',
      'error',
      '-show_streams',
      '-show_format',
      '-of',
      'json',
      preset.format === 'png' ? join(target, '000001.png') : target,
    ]);
    const info = JSON.parse(stdout) as {
      streams: { codec_type: string; width?: number; height?: number }[];
      format: { duration?: string };
    };
    const frame = info.streams.find((stream) => stream.codec_type === 'video');
    if (preset.format !== 'm4a' && (frame?.width !== width || frame?.height !== height))
      throw new Error('Export dimensions failed validation');
    if (
      !['gif', 'png'].includes(preset.format) &&
      !info.streams.some((stream) => stream.codec_type === 'audio')
    )
      throw new Error('Export audio failed validation');
    if (
      preset.format !== 'png' &&
      (!Number.isFinite(Number(info.format.duration)) ||
        Math.abs(Number(info.format.duration) - rendered.durationInFrames / rendered.fps) > 0.2)
    )
      throw new Error('Export duration failed validation');
    job.signal?.throwIfAborted();
    const outputs = [{ target, output: job.output, folder: preset.format === 'png' }];
    const socialStem =
      preset.format === 'png' ? job.output : job.output.slice(0, -extname(job.output).length);
    for (const name of readdirSync(work).filter((name) =>
      /^source-post-[a-z]+\.(txt|png)$/.test(name),
    )) {
      outputs.push({
        target: join(work, name),
        output: socialStem + name.slice('source'.length),
        folder: false,
      });
    }
    if (preset.subtitles === 'sidecar') {
      const stem = job.output.slice(
        0,
        job.output.length - (preset.format === 'png' ? 0 : extname(job.output).length),
      );
      for (const ext of ['srt', 'vtt'] as const) {
        const subtitle = serializeSubtitles(addBrandBookends(project), ext);
        if (subtitle) {
          const temp = join(work, 'subtitles.' + ext);
          writeFileSync(temp, subtitle);
          outputs.push({ target: temp, output: stem + '.' + ext, folder: false });
        }
      }
    }
    if (
      preset.format === 'png' &&
      Math.abs(
        readdirSync(target).length - (rendered.durationInFrames * preset.fps) / rendered.fps,
      ) > 1
    )
      throw new Error('PNG frame count failed validation');
    const committed: typeof outputs = [];
    const backups: { destination: string; backup: string }[] = [];
    try {
      for (const [index, item] of outputs.entries()) {
        const existing = lstatSync(item.output, { throwIfNoEntry: false });
        if (existing) {
          if (!overwrite || (item.folder ? !existing.isDirectory() : !existing.isFile()))
            throw new Error('Export destination already exists');
          if (item.folder && readdirSync(item.output).some((name) => !/^\d{6,}\.png$/.test(name)))
            throw new Error('PNG destination contains other files');
          const backup = join(work, 'previous-' + index);
          renameSync(item.output, backup);
          backups.push({ destination: item.output, backup });
        }
        if (item.folder) renameSync(item.target, item.output);
        else linkSync(item.target, item.output);
        committed.push(item);
      }
    } catch (error) {
      for (const item of committed) rmSync(item.output, { recursive: item.folder, force: true });
      for (const item of backups) renameSync(item.backup, item.destination);
      throw error;
    }
    return {
      ...rendered,
      output: job.output,
      width,
      height,
      fps: preset.fps,
      durationInFrames: Math.round((rendered.durationInFrames * preset.fps) / rendered.fps),
      bytes: statSync(preset.format === 'png' ? join(job.output, '000001.png') : job.output).size,
    };
  } finally {
    job.signal?.removeEventListener('abort', abort);
    rmSync(work, { recursive: true, force: true, maxRetries: 3 });
  }
}
