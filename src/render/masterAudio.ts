import { realpathSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { RenderInternals, type RenderMediaOptions } from '@remotion/renderer';
import { audioPlan } from '@core/project/audio';
import { MIX_RATE, mixPcm } from '@audio/mix';
import type { RenderJob } from './renderProject';

export async function prepareAudioMix(
  job: Pick<RenderJob, 'project' | 'projectDir' | 'binariesDirectory' | 'signal'>,
  work: string,
  cancelSignal: RenderMediaOptions['cancelSignal'],
) {
  const { duration, clips } = audioPlan(job.project);
  const root = realpathSync(job.projectDir);
  const ffmpeg = (args: string[], logLevel: 'info' | 'error' = 'error') =>
    RenderInternals.callFf({
      bin: 'ffmpeg',
      args: ['-hide_banner', '-loglevel', logLevel, '-y', ...args],
      indent: false,
      logLevel: 'error',
      binariesDirectory: job.binariesDirectory ?? null,
      cancelSignal,
    });
  const inputs = [];
  for (const [i, clip] of clips.entries()) {
    job.signal?.throwIfAborted();
    const input = realpathSync(resolve(root, clip.asset.file));
    if (!input.startsWith(root + sep)) throw new Error('Audio asset escapes project folder');
    const file = join(work, `clip-${i}.wav`);
    await ffmpeg([
      '-protocol_whitelist',
      'file,pipe',
      '-ss',
      String(clip.trim),
      '-i',
      input,
      '-t',
      String(clip.length),
      '-vn',
      '-ac',
      '2',
      '-ar',
      String(MIX_RATE),
      '-c:a',
      'pcm_s16le',
      file,
    ]);
    inputs.push({ clip, file });
  }
  const mix = join(work, 'mix.f32');
  await mixPcm(inputs, duration, mix, job.signal, job.project.settings.ducking);
  const pcm = ['-f', 'f32le', '-ar', String(MIX_RATE), '-ac', '2', '-i', mix];
  const target = `loudnorm=I=${job.project.settings.loudness}:TP=-2:LRA=11`;
  const analysis = await ffmpeg(
    [...pcm, '-af', target + ':print_format=json', '-f', 'null', '-'],
    'info',
  );
  const json = analysis.stderr.match(/\{\s*"input_i"[\s\S]*?\}/u)?.[0];
  if (!json) throw new Error('FFmpeg did not report audio loudness');
  const measured = JSON.parse(json) as Record<string, string>;
  return { pcm, mix, measured, inputs, target, ffmpeg };
}

export async function masterAudio(
  job: RenderJob,
  video: string,
  output: string,
  work: string,
  cancelSignal: RenderMediaOptions['cancelSignal'],
) {
  const { pcm, measured, target, ffmpeg } = await prepareAudioMix(job, work, cancelSignal);
  const fields = { I: 'input_i', TP: 'input_tp', LRA: 'input_lra', thresh: 'input_thresh' };
  const finite = Object.values(fields).every((key) => Number.isFinite(Number(measured[key])));
  job.signal?.throwIfAborted();
  const filter = finite
    ? target +
      ':linear=true:' +
      Object.entries(fields)
        .map(([name, key]) => `measured_${name}=${Number(measured[key])}`)
        .join(':')
    : target;
  await ffmpeg([
    '-i',
    video,
    ...pcm,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-c:v',
    'copy',
    '-af',
    filter,
    '-ar',
    String(MIX_RATE),
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    output,
  ]);
}
