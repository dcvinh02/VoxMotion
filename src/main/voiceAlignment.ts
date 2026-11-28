import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { z } from 'zod';
import { normalizeSpeech } from '../core/speech/normalize';
import type { WordTime } from '../core/speech/voiceTiming';
import { audioPreview } from '../audio/decode';
import { ProviderError } from '../providers';

const run = promisify(execFile);
const sha = '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe';
const bytes = 147_951_465;
const url =
  'https://huggingface.co/ggerganov/whisper.cpp/resolve/80da2d8bfee42b0e836fc3a9890373e5defc00a6/ggml-base.bin';
const downloads = new Map<
  string,
  { promise: Promise<void>; listeners: Set<(fraction: number) => void> }
>();

async function modelFile(dataDir: string, progress: (fraction: number) => void) {
  const dir = join(dataDir, 'cache', 'voice-models');
  const file = join(dir, `whisper-base-${sha.slice(0, 8)}.bin`);
  if (existsSync(file)) return file;
  let job = downloads.get(file);
  if (!job) {
    const listeners = new Set<(fraction: number) => void>();
    const promise = (async () => {
      mkdirSync(dir, { recursive: true });
      const temp = file + '.' + randomUUID();
      const hash = createHash('sha256');
      let done = 0;
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
        if (!response.ok || !response.body) throw new Error('Download failed');
        const meter = new Transform({
          transform(chunk: Buffer, _encoding, callback) {
            done += chunk.length;
            if (done > bytes) {
              callback(new Error('Unexpected model size'));
              return;
            }
            hash.update(chunk);
            for (const listener of listeners) listener(Math.min(0.99, done / bytes));
            callback(null, chunk);
          },
        });
        await pipeline(
          Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
          meter,
          createWriteStream(temp, { flags: 'wx' }),
        );
        if (hash.digest('hex') !== sha) throw new Error('Invalid model checksum');
        renameSync(temp, file);
        for (const listener of listeners) listener(1);
      } catch {
        throw new ProviderError('network');
      } finally {
        rmSync(temp, { force: true });
      }
    })().finally(() => {
      downloads.delete(file);
    });
    job = { promise, listeners };
    downloads.set(file, job);
  }
  job.listeners.add(progress);
  try {
    await job.promise;
  } finally {
    job.listeners.delete(progress);
  }
  return file;
}

const transcript = z.object({
  transcription: z.array(
    z.object({
      text: z.string(),
      offsets: z.object({ from: z.number(), to: z.number() }),
    }),
  ),
});

export async function alignRecording(
  dataDir: string,
  input: string,
  script: string,
  language: string,
  seconds: number,
  binaries: string | null,
  progress: (fraction: number) => void,
): Promise<WordTime[]> {
  const executable =
    process.env.VOXMOTION_WHISPER_BIN ||
    ['/opt/homebrew/bin/whisper-cli', '/usr/local/bin/whisper-cli'].find(existsSync) ||
    'whisper-cli';
  try {
    await run(executable, ['--help'], { timeout: 5000 });
  } catch (error) {
    if (typeof (error as NodeJS.ErrnoException).code === 'string')
      throw new ProviderError('alignmentRuntime');
  }
  const model = await modelFile(dataDir, progress);
  const work = mkdtempSync(join(tmpdir(), 'vox-align-'));
  try {
    const pcm = join(work, 'recording.wav'),
      output = join(work, 'alignment');
    writeFileSync(pcm, await audioPreview(input, binaries, seconds + 1, 16000));
    await run(
      executable,
      [
        '-m',
        model,
        '-f',
        pcm,
        '-l',
        language.split('-')[0]!,
        '--prompt',
        script,
        '-ml',
        '1',
        '-sow',
        '-oj',
        '-of',
        output,
        '-np',
        '-t',
        '2',
      ],
      { timeout: 240_000, maxBuffer: 4_000_000 },
    );
    return transcript
      .parse(JSON.parse(readFileSync(output + '.json', 'utf8')))
      .transcription.flatMap((row) => {
        const words = normalizeSpeech(row.text.trim(), language).spoken.match(/\S+/gu) ?? [];
        return words.map((text, index) => ({
          text,
          startMs: row.offsets.from + ((row.offsets.to - row.offsets.from) * index) / words.length,
          endMs:
            row.offsets.from + ((row.offsets.to - row.offsets.from) * (index + 1)) / words.length,
        }));
      });
  } catch {
    throw new ProviderError('alignmentFailed');
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
