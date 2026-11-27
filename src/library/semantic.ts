import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import type { LibraryQuery, LibrarySearch } from '@core/library';
import type { LibraryStore } from './store';

const MODEL = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
const REVISION = '2c4055b12046f11709e9df2c122e59ffbdc2f900';
const FILES = ['tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx'] as const;
type Embed = (texts: string[]) => Promise<Float32Array[]>;

const sessions = new Map<string, Promise<Embed>>();

function modelPaths(dataDir: string) {
  const cache = join(dataDir, 'cache', 'library-model');
  return { cache, ready: join(cache, 'ready-v1') };
}

export function modelAvailable(dataDir: string): boolean {
  const { cache, ready } = modelPaths(dataDir);
  return existsSync(ready) && FILES.every((file) => existsSync(join(cache, file)));
}

async function runtime(dataDir: string, download: boolean): Promise<Embed> {
  let loaded = sessions.get(dataDir);
  if (!loaded) {
    loaded = (async () => {
      const { cache, ready } = modelPaths(dataDir);
      if (download) {
        mkdirSync(join(cache, 'onnx'), { recursive: true });
        for (const file of FILES) {
          const path = join(cache, file);
          if (existsSync(path)) continue;
          const partial = path + '.part';
          const offset = statSync(partial, { throwIfNoEntry: false })?.size ?? 0;
          const url = `https://huggingface.co/${MODEL}/resolve/${REVISION}/${file}?download=true`;
          const signal = AbortSignal.timeout(240000);
          let response = await fetch(url, {
            signal,
            headers: offset ? { Range: `bytes=${offset}-` } : undefined,
          });
          if (response.status === 416 && offset) {
            rmSync(partial, { force: true });
            response = await fetch(url, { signal });
          }
          if (!response.ok || !response.body)
            throw new Error(`Model download failed (${response.status})`);
          const append = response.status === 206;
          if (append && !response.headers.get('content-range')?.startsWith(`bytes ${offset}-`))
            throw new Error('Model download returned an unexpected range');
          await pipeline(response.body, createWriteStream(partial, { flags: append ? 'a' : 'w' }));
          renameSync(partial, path);
        }
      }
      const { Tokenizer } = await import('@huggingface/tokenizers');
      const { InferenceSession, Tensor } = await import('onnxruntime-node');
      const tokenizer = new Tokenizer(
        JSON.parse(readFileSync(join(cache, FILES[0]), 'utf8')),
        JSON.parse(readFileSync(join(cache, FILES[1]), 'utf8')),
      );
      const session = await InferenceSession.create(join(cache, FILES[2]), {
        intraOpNumThreads: 2,
        interOpNumThreads: 1,
      });
      const embed: Embed = async (texts) => {
        const encodings = texts.map((text) => tokenizer.encode(text).ids.slice(0, 128));
        const columns = Math.max(...encodings.map((ids) => ids.length));
        const ids = new BigInt64Array(texts.length * columns);
        const mask = new BigInt64Array(ids.length);
        encodings.forEach((tokens, row) =>
          tokens.forEach((token, i) => {
            ids[row * columns + i] = BigInt(token);
            mask[row * columns + i] = 1n;
          }),
        );
        const shape = [texts.length, columns];
        const feeds: Record<string, InstanceType<typeof Tensor>> = {
          input_ids: new Tensor('int64', ids, shape),
          attention_mask: new Tensor('int64', mask, shape),
        };
        if (session.inputNames.includes('token_type_ids'))
          feeds.token_type_ids = new Tensor('int64', new BigInt64Array(ids.length), shape);
        const outputs = await session.run(feeds);
        const output = outputs.last_hidden_state ?? outputs[session.outputNames[0]!];
        const dimensions = output?.dims[2];
        if (!dimensions || !(output.data instanceof Float32Array))
          throw new Error('Unexpected embedding output');
        const values = output.data;
        return encodings.map((tokens, row) => {
          const vector = new Float32Array(dimensions);
          for (let i = 0; i < tokens.length; i++) {
            const base = (row * columns + i) * dimensions;
            for (let j = 0; j < dimensions; j++) vector[j] = vector[j]! + values[base + j]!;
          }
          const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
          return vector.map((value) => value / norm);
        });
      };
      if (download) {
        await embed(['Tiếng Việt']);
        mkdirSync(cache, { recursive: true });
        writeFileSync(ready, MODEL);
      }
      return embed;
    })();
    sessions.set(dataDir, loaded);
  }
  try {
    return await loaded;
  } catch (error) {
    sessions.delete(dataDir);
    throw error;
  }
}

export async function downloadLibraryModel(dataDir: string): Promise<void> {
  await runtime(dataDir, true);
}

export async function semanticSearch(
  store: LibraryStore,
  dataDir: string,
  query: LibraryQuery,
  fallback: LibrarySearch,
): Promise<LibrarySearch> {
  const phrase = query.text?.trim();
  if (!phrase || !modelAvailable(dataDir)) return fallback;
  const offset = query.offset ?? 0;
  const limit = query.limit ?? 24;
  const window = Math.ceil(32 / limit) * limit;
  if (offset + limit > window) return fallback;
  const shortlist = store.search({ ...query, offset: 0, limit: window }).items;
  if (!shortlist.length) shortlist.push(...fallback.items);
  if (!shortlist.length) return fallback;
  try {
    const embed = await runtime(dataDir, false);
    const missing = shortlist.filter((asset) => !store.embedding(asset.id, MODEL));
    const phraseVector = (await embed([phrase]))[0]!;
    for (let i = 0; i < missing.length; i += 8) {
      const batch = missing.slice(i, i + 8);
      const vectors = await embed(
        batch.map((asset) =>
          [asset.name, ...asset.labels.vi, ...asset.labels.en, asset.description]
            .join(' ')
            .slice(0, 1300),
        ),
      );
      for (const [index, asset] of batch.entries())
        store.setEmbedding(asset, MODEL, vectors[index]!);
    }
    const items = shortlist
      .map((asset, rank) => {
        const vector = store.embedding(asset.id, MODEL);
        const score = vector?.reduce((sum, value, i) => sum + value * phraseVector[i]!, 0) ?? 0;
        return { asset, score: score * 0.82 + 0.18 / (rank + 1) };
      })
      .sort((a, b) => b.score - a.score)
      .map(({ asset }) => asset);
    return {
      ...fallback,
      items: items.slice(offset, offset + limit),
      more: fallback.more || items.length > offset + limit,
    };
  } catch {
    return fallback;
  }
}
