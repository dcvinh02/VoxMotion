import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PNG } from 'pngjs';
import { expect, it } from 'vitest';
import { tagAudio, tagImage } from '../../src/library/autoTag';
import { segmentPhoto, tagAudioWithModel } from '../../src/library/recognitionModels';

function settings() {
  const data = process.env.VOXMOTION_RECOGNITION_DATA;
  const fixtures = process.env.VOXMOTION_RECOGNITION_FIXTURES;
  if (!data || !fixtures)
    throw new Error('Set VOXMOTION_RECOGNITION_DATA and VOXMOTION_RECOGNITION_FIXTURES');
  for (const file of ['yamnet.onnx', 'yamnet.csv', 'u2netp.onnx']) {
    if (!existsSync(join(data, 'cache', 'recognition', file)))
      throw new Error('Missing recognition model file: ' + file);
  }
  return { data, fixtures };
}

it('classifies development and held-out recordings under randomized filenames', async () => {
  const { data, fixtures } = settings();
  const groups = {
    development: {
      music: ['jazz_guitar', 'piano', 'arcade_music', 'cinematic'],
      sfx: ['typing', 'thunder', 'fireworks', 'applause'],
      ambience: ['birds1', 'birds2', 'rain', 'crowd_cheering'],
    },
    heldOut: {
      music: ['collectathon', 'hindrance-of-a-fish', 'guitar'],
      sfx: ['car-horn', 'siren'],
      ambience: ['water-stream', 'nature-forest-day', 'home-air-conditioner'],
      voice: ['voice'],
    },
  };
  const scratch = mkdtempSync(join(tmpdir(), 'vox-recognition-benchmark-'));
  let count = 0;
  try {
    for (const [cohort, labels] of Object.entries(groups)) {
      for (const [expected, names] of Object.entries(labels)) {
        const errors: string[] = [];
        for (const name of names) {
          const renamed = join(scratch, `audio (${(++count * 37) % 109}).wav`);
          copyFileSync(join(fixtures, name + '.wav'), renamed);
          const duration = Number(
            execFileSync('ffprobe', [
              '-v',
              'error',
              '-show_entries',
              'format=duration',
              '-of',
              'csv=p=0',
              renamed,
            ]).toString(),
          );
          const wav = execFileSync(
            'ffmpeg',
            [
              '-v',
              'error',
              '-i',
              renamed,
              '-t',
              '24',
              '-ac',
              '1',
              '-ar',
              '16000',
              '-f',
              'wav',
              'pipe:1',
            ],
            { maxBuffer: 2_000_000 },
          );
          const result = await tagAudioWithModel(data, wav, tagAudio(wav, duration));
          if (result.kind !== expected) errors.push(`${name} → ${result.kind}`);
        }
        const correct = names.length - errors.length;
        process.stdout.write(
          `${cohort} ${expected}: ${correct}/${names.length} ${errors.join(', ')}\n`,
        );
        expect
          .soft(correct / names.length, `${cohort} ${expected}: ${errors.join(', ')}`)
          .toBeGreaterThanOrEqual(0.9);
      }
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

it('segments a NASA photo with the model and keeps the image dimensions ratio', async () => {
  const { data } = settings();
  const file = resolve('src/ui/art/assets/apollo17.jpg');
  const dimensions = execFileSync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'stream=width,height',
    '-of',
    'csv=s=x:p=0',
    file,
  ])
    .toString()
    .trim();
  const [width, height] = dimensions.split('x').map(Number);
  const rgba = Array.from(
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      file,
      '-vf',
      'scale=256:256',
      '-frames:v',
      '1',
      '-pix_fmt',
      'rgba',
      '-f',
      'rawvideo',
      'pipe:1',
    ]),
  );
  const pixels = { width: width!, height: height!, size: 256, rgba };
  const base = tagImage(pixels, false, 0, true);
  const result = await segmentPhoto(data, pixels, base);
  expect(result.analysis.photoStyle).toBe('cutout');
  const mask = PNG.sync.read(Buffer.from(result.analysis.mask!, 'base64'));
  expect(Math.abs(mask.width / mask.height - width! / height!)).toBeLessThan(0.02);
  expect(mask.data.some((value, index) => index % 4 === 3 && value === 0)).toBe(true);
  expect(mask.data.some((value, index) => index % 4 === 3 && value === 255)).toBe(true);
});
