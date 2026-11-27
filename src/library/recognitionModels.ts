import { createHash } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { InferenceSession, Tensor } from 'onnxruntime-node';
import { encodePhotoAlpha } from './photoAlpha';
import { Tokenizer } from '@huggingface/tokenizers';
import type { LibraryCategory } from '@core/library';
import type { Pixels, tagAudio, tagImage } from './autoTag';

const clip = 'Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523';
const yamnet = 'rostrumstudios/yamnet/resolve/8a60ee8ab77a3306461331f5011a1df603f4b38b';
const files = [
  [
    clip,
    'onnx/model_quantized.onnx',
    'clip.onnx',
    '0898a3facfdb27f0a041e57649b4989cfd094e4a0040d6ae75ed69917dfc7328',
  ],
  [clip, 'tokenizer.json', 'tokenizer.json'],
  [clip, 'tokenizer_config.json', 'tokenizer_config.json'],
  [
    yamnet,
    'yamnet.onnx',
    'yamnet.onnx',
    '1510041dce24a2e9e84ec546807ac408ae496da6d1ed41bc3ccba649623f8e19',
  ],
  [
    yamnet,
    'yamnet_class_map.csv',
    'yamnet.csv',
    'cdf24d193e196d9e95912a2667051ae203e92a2ba09449218ccb40ef787c6df2',
  ],
  [
    'edgetools/u2netp/resolve/25dee37ab19c5b6ad64ba6578eba63f1ae07720c',
    'u2netp.onnx',
    'u2netp.onnx',
    '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
  ],
] as const;
const root = (dir: string) => join(dir, 'cache', 'recognition');
const sessions = new Map<string, Promise<InferenceSession>>();

export async function downloadRecognitionModels(
  dir: string,
  signal: AbortSignal,
  progress: (done: number, total: number) => void,
) {
  const folder = root(dir);
  mkdirSync(folder, { recursive: true });
  for (const [index, [repo, remote, file, expected]] of files.entries()) {
    signal.throwIfAborted();
    progress(index, files.length);
    const target = join(folder, file);
    if (existsSync(target)) continue;
    const tmp = target + '.part';
    try {
      const response = await fetch(`https://huggingface.co/${repo}/${remote}`, { signal });
      if (!response.ok || !response.body) throw new Error('Recognition download failed: ' + file);
      await pipeline(response.body, createWriteStream(tmp), { signal });
      if (expected) {
        const sha = createHash('sha256');
        for await (const chunk of createReadStream(tmp)) sha.update(chunk);
        if (sha.digest('hex') !== expected)
          throw new Error('Recognition model failed integrity check');
      }
      renameSync(tmp, target);
    } finally {
      rmSync(tmp, { force: true });
    }
  }
  progress(files.length, files.length);
  return files.length;
}

function model(file: string) {
  let session = sessions.get(file);
  if (!session) {
    session = InferenceSession.create(file, { intraOpNumThreads: 2, interOpNumThreads: 1 });
    sessions.set(file, session);
    void session.catch(() => sessions.delete(file));
  }
  return session;
}

export async function tagImageWithModel(
  dir: string,
  pixels: Pixels,
  categories: LibraryCategory[],
  base: ReturnType<typeof tagImage>,
) {
  const folder = root(dir);
  if (!files.slice(0, 3).every((entry) => existsSync(join(folder, entry[2])))) return base;
  const session = await model(join(folder, 'clip.onnx'));
  const tokenizer = new Tokenizer(
    JSON.parse(readFileSync(join(folder, 'tokenizer.json'), 'utf8')),
    JSON.parse(readFileSync(join(folder, 'tokenizer_config.json'), 'utf8')),
  );
  const vocabulary = categories
    .filter((category) => category.root === 'images' && category.parentId !== null)
    .slice(0, 64);
  if (!vocabulary.length) return base;
  const prompts = vocabulary.map(({ en }) =>
    tokenizer.encode('An image of ' + en, { add_special_tokens: true }).ids.slice(0, 32),
  );
  const cols = Math.max(...prompts.map((tokens) => tokens.length));
  const ids = new BigInt64Array(cols * prompts.length);
  const attention = new BigInt64Array(ids.length);
  for (const [row, idsInRow] of prompts.entries())
    for (const [column, token] of idsInRow.entries()) {
      ids[row * cols + column] = BigInt(token);
      attention[row * cols + column] = 1n;
    }
  const size = 224;
  const data = new Float32Array(3 * size * size);
  const means = [0.48145466, 0.4578275, 0.40821073];
  const std = [0.26862954, 0.26130258, 0.27577711];
  const { width, height, rgba } = pixels;
  const square = Math.min(width, height);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const sourceX = Math.floor(
        ((((x + 0.5) * square) / size + (width - square) / 2) / width) * pixels.size,
      );
      const sourceY = Math.floor(
        ((((y + 0.5) * square) / size + (height - square) / 2) / height) * pixels.size,
      );
      const index = 4 * (sourceY * pixels.size + sourceX);
      const alpha = rgba[index + 3]! / 255;
      for (let channel = 0; channel < 3; channel++)
        data[channel * size * size + y * size + x] =
          ((alpha * rgba[index + channel]!) / 255 + 1 - alpha - means[channel]!) / std[channel]!;
    }
  const shape = [prompts.length, cols];
  const outputs = await session.run({
    input_ids: new Tensor('int64', ids, shape),
    attention_mask: new Tensor('int64', attention, shape),
    pixel_values: new Tensor('float32', data, [1, 3, size, size]),
  });
  const logits = outputs.logits_per_image?.data;
  if (!(logits instanceof Float32Array) || logits.length !== vocabulary.length) return base;
  const ranked = Array.from(logits, (score, index) => ({ score, label: vocabulary[index]! })).sort(
    (a, b) => b.score - a.score,
  );
  const first = ranked[0]!;
  const margin = first.score - (ranked[1]?.score ?? first.score);
  if (margin < 0.45 || ['background', 'icon'].includes(base.analysis.visual)) return base;
  return {
    ...base,
    slug: first.label.slug,
    confidence: Math.min(0.95, 0.45 + margin / 14),
    labels: { vi: [...base.labels.vi, first.label.vi], en: [...base.labels.en, first.label.en] },
  };
}

export async function tagAudioWithModel(
  dir: string,
  wav: Buffer,
  base: ReturnType<typeof tagAudio>,
): Promise<ReturnType<typeof tagAudio>> {
  const folder = root(dir);
  if (!files.slice(3, 5).every((entry) => existsSync(join(folder, entry[2])))) return base;
  const session = await model(join(folder, 'yamnet.onnx'));
  let start = 12;
  while (start + 8 < wav.length && wav.toString('ascii', start, start + 4) !== 'data') {
    const size = wav.readUInt32LE(start + 4);
    start += 8 + size + (size % 2);
  }
  if (start + 8 >= wav.length) return base;
  const sample = new Float32Array(Math.max(16000, Math.floor((wav.length - start - 8) / 2)));
  for (let i = 0; start + 9 + 2 * i < wav.length; i++)
    sample[i] = wav.readInt16LE(start + 8 + 2 * i) / 32768;
  const outputs = await session.run({
    [session.inputNames[0]!]: new Tensor('float32', sample, [sample.length]),
  });
  const scores = Object.values(outputs).find((output) => output.dims.at(-1) === 521)?.data;
  if (!(scores instanceof Float32Array)) return base;
  const labels = readFileSync(join(folder, 'yamnet.csv'), 'utf8')
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(',').slice(2).join(',').replace(/^"|"$/g, ''));
  const scored = labels
    .map((label, i) => {
      let score = 0;
      let peak = 0;
      for (let frame = 0; frame < scores.length; frame += labels.length) {
        const value = scores[frame + i]!;
        score += value;
        peak = Math.max(peak, value);
      }
      return { label, score: score / (scores.length / labels.length), peak };
    })
    .sort((a, b) => b.score - a.score);
  const music = /^(music|musical instrument|piano|guitar|singing|drum)| music$/i;
  const speech = /^(speech|narration|conversation|whisper|monologue)/i;
  const event =
    /keyboard|typing|click|slam|explosion|firework|thump|impact|swoosh|applause|horn|siren|door|footstep/i;
  const setting =
    /rain|water|wind|ocean|stream|traffic|crowd|cheering|bird|forest|air conditioning/i;
  const head = scored[0];
  if (!head) return base;
  const scene = scored.find(
    ({ label, score, peak }) =>
      setting.test(label) &&
      (score >= 0.12 || (/crowd|cheering/i.test(label) && score >= 0.055 && peak >= 0.27)),
  );
  const transient = scored.find(
    ({ label, score, peak }) =>
      event.test(label) && (score >= 0.29 || (score >= 0.045 && peak >= 0.86)),
  );
  let best = head;
  let kind = base.kind;
  if (head.score >= 0.24 && music.test(head.label)) kind = 'music';
  else if (transient) {
    kind = 'sfx';
    best = transient;
  } else if (
    scene &&
    (base.audio.duration ?? 0) >= 4 &&
    (!speech.test(head.label) || head.score < 0.28)
  ) {
    kind = 'ambience';
    best = scene;
  } else if (head.score >= 0.24 && speech.test(head.label)) kind = 'voice';
  else if (head.score < 0.24) return base;
  const tag = best.label.toLowerCase();
  const genre =
    kind === 'music'
      ? scored
          .find(
            ({ label, score }) =>
              score >= 0.12 &&
              /(?:rock|pop|classical|jazz|hip hop|country|blues|folk|electronic|ambient|dance).*music/i.test(
                label,
              ),
          )
          ?.label.slice(0, 80)
      : undefined;
  const slug =
    kind === 'ambience'
      ? /rain|water|ocean|stream/.test(tag)
        ? 'water'
        : /wind|bird/.test(tag)
          ? 'forest'
          : /crowd|cheering/.test(tag)
            ? 'crowd'
            : /traffic|vehicle/.test(tag)
              ? 'city'
              : undefined
      : kind === 'music'
        ? base.audio.bpm && base.audio.bpm >= 115
          ? 'upbeat'
          : 'calm'
        : kind === 'sfx'
          ? /keyboard|typing|click/.test(tag)
            ? 'click'
            : /explosion|firework|impact|thump/.test(tag)
              ? 'impact'
              : /applause|footstep/.test(tag)
                ? 'people'
                : /siren|horn/.test(tag)
                  ? 'mechanical'
                  : base.kind === 'sfx'
                    ? base.slug
                    : undefined
          : undefined;
  const vi = {
    music: 'nhạc nền',
    voice: 'giọng nói',
    sfx: 'hiệu ứng âm thanh',
    ambience: 'âm thanh môi trường',
  }[kind];
  return {
    ...base,
    kind,
    slug,
    confidence: Math.max(
      base.kind === kind ? base.confidence : 0.5,
      best.score,
      kind === 'sfx' ? best.peak * 0.72 : 0,
    ),
    labels: {
      vi: [vi],
      en: [...new Set([kind, best.label, ...(slug ? [slug] : []), ...(genre ? [genre] : [])])].map(
        (label) => label.slice(0, 80),
      ),
    },
    audio: { ...base.audio, mood: kind === 'music' ? slug : undefined, genre },
  };
}

export function alphaMask(output: Float32Array, side: number, width: number, height: number) {
  let clear = 0;
  let solid = 0;
  for (const alpha of output) {
    if (!Number.isFinite(alpha)) return undefined;
    if (alpha <= 0.22) clear++;
    if (alpha >= 0.82) solid++;
  }
  const total = side * side;
  if (
    output.length !== total ||
    clear < total * 0.14 ||
    solid < total * 0.06 ||
    solid > total * 0.79 ||
    clear + solid < total * 0.78
  )
    return undefined;
  return encodePhotoAlpha(side, width, height, (i) =>
    Math.round(Math.max(0, Math.min(1, (output[i]! - 0.18) / 0.68)) * 255),
  );
}

export async function segmentPhoto(
  dir: string,
  pixels: Pixels,
  base: ReturnType<typeof tagImage>,
): Promise<ReturnType<typeof tagImage>> {
  const path = join(root(dir), 'u2netp.onnx');
  if (!base.analysis.maskAttempted || !existsSync(path)) return base;
  const fallback = {
    ...base,
    analysis: { ...base.analysis, mask: undefined, photoStyle: 'pasted' as const },
  };
  const session = await model(path);
  const sample = pixels.detail ?? pixels;
  const side = 320;
  const input = new Float32Array(side * side * 3);
  const means = [0.485, 0.456, 0.406];
  const deviations = [0.229, 0.224, 0.225];
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const offset =
        4 *
        (Math.floor((y * sample.size) / side) * sample.size + Math.floor((x * sample.size) / side));
      for (let channel = 0; channel < 3; channel++)
        input[channel * side * side + y * side + x] =
          (sample.rgba[offset + channel]! / 255 - means[channel]!) / deviations[channel]!;
    }
  const predictions = await session.run({
    [session.inputNames[0]!]: new Tensor('float32', input, [1, 3, side, side]),
  });
  const data = predictions[session.outputNames[0]!]?.data;
  const mask =
    data instanceof Float32Array ? alphaMask(data, side, pixels.width, pixels.height) : undefined;
  return mask ? { ...base, analysis: { ...base.analysis, mask, photoStyle: 'cutout' } } : fallback;
}
