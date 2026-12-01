export const moduleInfo = { name: 'providers', ready: true } as const;

import type { AiError, CatalogItem, ProviderConfig } from '../core/ai';

export type LLMRequest = {
  model: string;
  prompt: string;
  maxTokens: number;
  schema?: Record<string, unknown>;
  media?: { mime: string; base64: string };
  signal?: AbortSignal;
};
export type Usage = { input?: number; output?: number; chars?: number };
export type ImageRequest = {
  model: string;
  prompt: string;
  size?: '1024x1024' | '1536x1024' | '1024x1536';
};
export interface LLMProvider {
  listModels(): Promise<CatalogItem[]>;
  generate(input: LLMRequest): Promise<{ text: string; usage: Usage }>;
  generateImage?(input: ImageRequest): Promise<{ png: Buffer; usage: Usage }>;
}
export type SpeechRequest = { model: string; voice: string; language: string; text: string };
export type Speech = {
  audio: Buffer;
  format: 'wav' | 'mp3';
  words?: { text: string; startMs: number; endMs: number }[];
  usage: Usage;
};
export interface TTSProvider {
  listVoices(): Promise<CatalogItem[]>;
  listModels?(): Promise<CatalogItem[]>;
  synthesize(input: SpeechRequest): Promise<Speech>;
}
export class ProviderError extends Error {
  constructor(readonly code: AiError) {
    super(code);
  }
}
type Row = Record<string, unknown>;
const row = (x: unknown): Row => (x && typeof x === 'object' ? (x as Row) : {});
const str = (x: unknown) => (typeof x === 'string' ? x : undefined);
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : undefined);
const bool = (x: unknown) => (typeof x === 'boolean' ? x : undefined);
const records = (x: unknown): Row[] => (Array.isArray(x) ? x.map(row) : []);
const strings = (x: unknown): string[] =>
  Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : [];
const required = (x: unknown) => {
  if (typeof x !== 'string' || !x) throw new ProviderError('response');
  return x;
};
const dataUrl = (media: NonNullable<LLMRequest['media']>) =>
  `data:${media.mime};base64,${media.base64}`;
const urls = {
  claude: 'https://api.anthropic.com/v1',
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  elevenlabs: 'https://api.elevenlabs.io',
  google: 'https://texttospeech.googleapis.com/v1',
};

export function providerEndpoint(config: ProviderConfig) {
  if (config.vendor !== 'compatible' && config.vendor !== 'local') return urls[config.vendor];
  let url: URL;
  try {
    url = new URL(config.endpoint ?? '');
  } catch {
    throw new ProviderError('invalid');
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
    (config.vendor === 'local' && !loopback)
  )
    throw new ProviderError('invalid');
  return url.href.replace(/\/+$/, '');
}

export function createProvider(config: ProviderConfig, key?: string, fetcher = fetch) {
  const { vendor } = config;
  const base = providerEndpoint(config);
  const headers: Record<string, string> = {};
  async function request(path: string, body?: Row, signal?: AbortSignal): Promise<Response> {
    if (signal?.aborted) throw new ProviderError('cancelled');
    if (!key && vendor !== 'local' && vendor !== 'compatible')
      throw new ProviderError('missingKey');
    if (key) {
      const header =
        vendor === 'gemini'
          ? 'x-goog-api-key'
          : vendor === 'elevenlabs'
            ? 'xi-api-key'
            : 'authorization';
      headers[header] = header === 'authorization' ? `Bearer ${key}` : key;
    }
    if (vendor === 'claude') headers['anthropic-version'] = '2026-10-21';
    let response: Response;
    const timeout = AbortSignal.timeout(body ? 120_000 : 30_000);
    const combinedSignal = signal ? AbortSignal.any([timeout, signal]) : timeout;
    try {
      response = await fetcher(base + path, {
        headers: body ? { ...headers, 'content-type': 'application/json' } : headers,
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        signal: combinedSignal,
      });
    } catch {
      if (signal?.aborted) throw new ProviderError('cancelled');
      throw new ProviderError('network');
    }
    if (response.ok) return response;
    const status = response.status;
    const error = await response.json().catch(() => ({}));
    const code = row(row(error).error);
    const detail = row(row(error).detail);
    const codes = [
      code.code,
      code.type,
      code.status,
      detail.status,
      detail.code,
      detail.type,
      ...records(code.details).map((value) => value.reason),
    ];
    if (
      status === 402 ||
      status === 429 ||
      codes.some((c) =>
        ['insufficient_quota', 'quota_exceeded', 'RESOURCE_EXHAUSTED'].includes(String(c)),
      )
    )
      throw new ProviderError('quota');
    if (
      vendor === 'elevenlabs' &&
      (status === 403 ||
        codes.some((c) =>
          ['authorization_error', 'missing_permissions', 'insufficient_permissions'].includes(
            String(c),
          ),
        ))
    )
      throw new ProviderError('permission');
    if (status === 401 || status === 403 || codes.includes('API_KEY_INVALID'))
      throw new ProviderError('auth');
    const missingResource =
      /\b(?:model|voice)\b[^\n]{0,200}\b(?:not found|does not exist|not available)\b/i;
    if (
      status === 404 ||
      codes.includes('model_not_found') ||
      codes.includes('voice_not_found') ||
      (status === 400 && missingResource.test(str(code.message) ?? str(detail.message) ?? ''))
    )
      throw new ProviderError('model');
    throw new ProviderError('response');
  }
  async function responseJson(path: string, body?: Row, signal?: AbortSignal): Promise<unknown> {
    try {
      const response: unknown = await (await request(path, body, signal)).json();
      if (key && JSON.stringify(response)?.includes(key)) throw new ProviderError('response');
      return response;
    } catch (error) {
      if (signal?.aborted) throw new ProviderError('cancelled');
      throw error instanceof ProviderError ? error : new ProviderError('response');
    }
  }
  async function json(path: string, body?: Row, signal?: AbortSignal) {
    return row(await responseJson(path, body, signal));
  }
  async function pages(
    load: (cursor?: string) => Promise<{ items: CatalogItem[]; next?: string }>,
  ) {
    const seen = new Set<string>();
    const items = new Map<string, CatalogItem>();
    let cursor: string | undefined;
    do {
      const page = await load(cursor);
      for (const item of page.items) items.set(item.id, item);
      cursor = page.next;
      if (cursor && seen.has(cursor)) throw new ProviderError('response');
      if (cursor) seen.add(cursor);
    } while (cursor);
    return [...items.values()];
  }
  function item(id: unknown, name?: unknown, extra?: Partial<CatalogItem>): CatalogItem {
    const value = required(id);
    return { id: value, name: str(name) ?? value, ...extra };
  }
  const llm: LLMProvider | undefined = ['claude', 'openai', 'gemini', 'compatible'].includes(vendor)
    ? {
        listModels: () =>
          pages(async (cursor) => {
            if (vendor === 'claude') {
              const result = await json(
                '/models?limit=1000' + (cursor ? '&after_id=' + encodeURIComponent(cursor) : ''),
              );
              return {
                items: records(result.data).map((model) => {
                  const capabilities = row(model.capabilities);
                  return item(model.id, model.display_name, {
                    image: bool(row(capabilities.image_input).supported),
                    json: bool(row(capabilities.structured_outputs).supported),
                    context: num(model.max_input_tokens),
                  });
                }),
                next: result.has_more ? required(result.last_id) : undefined,
              };
            }
            if (vendor === 'gemini') {
              const result = await json(
                '/models?pageSize=1000' +
                  (cursor ? '&pageToken=' + encodeURIComponent(cursor) : ''),
              );
              return {
                items: records(result.models).map((model) =>
                  item(required(model.name).replace(/^models\//, ''), model.displayName, {
                    context: num(model.inputTokenLimit),
                    image: model.inputModalities
                      ? strings(model.inputModalities).includes('IMAGE')
                      : undefined,
                    json: bool(model.supportsStructuredOutput),
                  }),
                ),
                next: str(result.nextPageToken),
              };
            }
            const result = await json(
              '/models' + (cursor ? '?after=' + encodeURIComponent(cursor) : ''),
            );
            const models = records(result.data);
            return {
              items: models.map((model) =>
                item(model.id, model.name, {
                  context: num(model.context_length),
                  image: bool(row(model.capabilities).vision),
                  json: bool(row(model.capabilities).structured_outputs),
                }),
              ),
              next: result.has_more ? required(result.last_id ?? models.at(-1)?.id) : undefined,
            };
          }),
        async generate({ model, prompt, maxTokens, schema, media, signal }) {
          if (vendor === 'claude') {
            const result = await json(
              '/messages',
              {
                model,
                max_tokens: maxTokens,
                messages: [
                  {
                    role: 'user',
                    content: [
                      { type: 'text', text: prompt },
                      ...(media
                        ? [
                            {
                              type: 'image',
                              source: {
                                type: 'base64',
                                media_type: media.mime,
                                data: media.base64,
                              },
                            },
                          ]
                        : []),
                    ],
                  },
                ],
                ...(schema ? { output_config: { format: { type: 'json_schema', schema } } } : {}),
              },
              signal,
            );
            const usage = row(result.usage);
            return {
              text: required(
                records(result.content)
                  .map((v) => str(v.text) ?? '')
                  .join(''),
              ),
              usage: {
                input:
                  (num(usage.input_tokens) ?? 0) +
                  (num(usage.cache_creation_input_tokens) ?? 0) +
                  (num(usage.cache_read_input_tokens) ?? 0),
                output: num(usage.output_tokens),
              },
            };
          }
          if (vendor === 'gemini') {
            const result = await json(
              '/models/' + encodeURIComponent(model) + ':generateContent',
              {
                contents: [
                  {
                    parts: [
                      { text: prompt },
                      ...(media
                        ? [{ inlineData: { mimeType: media.mime, data: media.base64 } }]
                        : []),
                    ],
                  },
                ],
                generationConfig: {
                  maxOutputTokens: maxTokens,
                  ...(schema
                    ? { responseMimeType: 'application/json', responseJsonSchema: schema }
                    : {}),
                },
              },
              signal,
            );
            const usage = row(result.usageMetadata);
            return {
              text: required(
                records(row(records(result.candidates)[0]?.content).parts)
                  .filter((v) => !v.thought)
                  .map((v) => str(v.text) ?? '')
                  .join(''),
              ),
              usage: {
                input: num(usage.promptTokenCount),
                output:
                  (num(usage.candidatesTokenCount) ?? 0) + (num(usage.thoughtsTokenCount) ?? 0),
              },
            };
          }
          const result = await json(
            '/chat/completions',
            {
              model,
              ...(vendor === 'openai'
                ? { max_completion_tokens: maxTokens }
                : { max_tokens: maxTokens }),
              messages: [
                {
                  role: 'user',
                  content: media
                    ? [
                        { type: 'text', text: prompt },
                        { type: 'image_url', image_url: { url: dataUrl(media) } },
                      ]
                    : prompt,
                },
              ],
              ...(schema
                ? {
                    response_format: {
                      type: 'json_schema',
                      json_schema: { name: 'voxmotion', strict: true, schema },
                    },
                  }
                : {}),
            },
            signal,
          );
          const usage = row(result.usage);
          return {
            text: required(row(records(result.choices)[0]?.message).content),
            usage: { input: num(usage.prompt_tokens), output: num(usage.completion_tokens) },
          };
        },
        ...(vendor === 'openai' || vendor === 'compatible'
          ? {
              async generateImage({ model, prompt, size }: ImageRequest) {
                const isGptImage = model.startsWith('gpt-image');
                const result = await json('/images/generations', {
                  model,
                  prompt,
                  size: size ?? '1024x1024',
                  ...(isGptImage
                    ? { background: 'transparent', output_format: 'png' }
                    : { response_format: 'b64_json' }),
                });
                const first = records(result.data)[0];
                const b64 = required(first?.b64_json);
                const usage = row(result.usage);
                return {
                  png: Buffer.from(b64, 'base64'),
                  usage: {
                    input: num(usage.input_tokens) ?? 1000,
                    output: num(usage.output_tokens) ?? 4000,
                  },
                };
              },
            }
          : {}),
      }
    : undefined;
  const tts: TTSProvider | undefined = ['openai', 'google', 'elevenlabs', 'local'].includes(vendor)
    ? {
        async listModels() {
          if (vendor === 'elevenlabs') {
            const raw = await responseJson('/v1/models');
            const models = records(raw).filter((m) => m.can_do_text_to_speech !== false);
            const rank = (id: string) => {
              if (/^eleven_v4/i.test(id)) return 0;
              if (/^eleven_v3/i.test(id)) return 1;
              if (id === 'eleven_multilingual_v2') return 2;
              if (/^eleven_flash_v2_5/i.test(id)) return 3;
              if (/^eleven_turbo_v2_5/i.test(id)) return 4;
              return 5;
            };
            return models
              .map((m) =>
                item(m.model_id, m.name, {
                  languages: records(m.languages)
                    .map((l) => str(l.language_id))
                    .filter((v): v is string => Boolean(v)),
                }),
              )
              .sort((a, b) => rank(a.id) - rank(b.id));
          }
          if (vendor === 'openai') {
            return [
              { id: 'gpt-4o-mini-tts', name: 'GPT-4o Mini TTS' },
              { id: 'tts-1', name: 'TTS-1' },
              { id: 'tts-1-hd', name: 'TTS-1 HD' },
            ];
          }
          if (vendor === 'google') {
            return [
              { id: 'neural2', name: 'Neural2' },
              { id: 'wavenet', name: 'WaveNet' },
              { id: 'standard', name: 'Standard' },
            ];
          }
          return [
            { id: 'kokoro', name: 'Kokoro Local' },
            { id: 'tts-1', name: 'Local TTS-1' },
          ];
        },
        async listVoices() {
          if (vendor === 'google')
            return records((await json('/voices')).voices).map((v) =>
              item(v.name, v.name, { languages: strings(v.languageCodes) }),
            );
          if (vendor === 'elevenlabs') {
            const categories = new Map<string, string>();
            const listed = await pages(async (cursor) => {
              const result = await json(
                '/v2/voices?page_size=100' +
                  (cursor ? '&next_page_token=' + encodeURIComponent(cursor) : ''),
              );
              return {
                items: records(result.voices).map((v) => {
                  const id = required(v.voice_id);
                  const category = str(v.category);
                  if (category) categories.set(id, category);
                  return item(id, v.name, {
                    languages: [
                      ...new Set(
                        [
                          row(v.labels).language,
                          ...records(v.verified_languages).map((l) => l.language),
                        ].filter((v): v is string => typeof v === 'string'),
                      ),
                    ],
                    ...(category ? { tier: category === 'professional' ? 'paid' : 'free' } : {}),
                  });
                }),
                next: result.has_more ? required(result.next_page_token) : undefined,
              };
            });
            return listed.sort(
              (a, b) =>
                (categories.get(a.id) === 'professional' ? 1 : 0) -
                (categories.get(b.id) === 'professional' ? 1 : 0),
            );
          }
          if (vendor === 'local') {
            const { voices } = await json('/audio/voices');
            if (!Array.isArray(voices)) throw new ProviderError('response');
            return voices.map((v) =>
              typeof v === 'string' ? item(v) : item(row(v).id, row(v).name),
            );
          }
          // OpenAI documents built-in voices but has no public list endpoint for them.
          const builtIn =
            'alloy ash ballad coral echo fable nova onyx sage shimmer verse marin cedar'.split(' ');
          const languages =
            'af ar hy az be bs bg ca zh hr cs da nl en et fi fr gl de el he hi hu is id it ja kn kk ko lv lt mk ms mr mi ne no fa pl pt ro ru sr sk sl es sw sv tl ta th tr uk ur vi cy'.split(
              ' ',
            );
          await json('/models');
          return builtIn.map((v) => item(v, v, { languages }));
        },
        async synthesize({ model, voice, language, text }) {
          const usage = { chars: [...text].length };
          if (vendor === 'google') {
            const result = await json('/text:synthesize', {
              input: { text },
              voice: { name: voice, languageCode: language },
              audioConfig: { audioEncoding: 'LINEAR16' },
            });
            return {
              audio: Buffer.from(required(result.audioContent), 'base64'),
              format: 'wav',
              usage,
            };
          }
          if (vendor === 'elevenlabs') {
            const result = await json(
              '/v1/text-to-speech/' +
                encodeURIComponent(voice) +
                '/with-timestamps?output_format=mp3_44100_128',
              {
                text,
                model_id: model,
              },
            );
            const alignment = row(result.alignment);
            const characters = strings(alignment.characters);
            const starts = Array.isArray(alignment.character_start_times_seconds)
              ? alignment.character_start_times_seconds
              : [];
            const ends = Array.isArray(alignment.character_end_times_seconds)
              ? alignment.character_end_times_seconds
              : [];
            const words: NonNullable<Speech['words']> = [];
            let current: (typeof words)[number] | undefined;
            for (const [i, char] of characters.entries()) {
              if (!char.trim()) {
                current = undefined;
                continue;
              }
              const start = num(starts[i]),
                end = num(ends[i]);
              if (start === undefined || end === undefined || end < start) continue;
              if (!current) {
                current = { text: '', startMs: Math.round(start * 1000), endMs: 0 };
                words.push(current);
              }
              current.text += char;
              current.endMs = Math.round(end * 1000);
            }
            return {
              audio: Buffer.from(required(result.audio_base64), 'base64'),
              format: 'mp3',
              words: words.length ? words : undefined,
              usage,
            };
          }
          const response = await request('/audio/speech', {
            model,
            voice: voice.startsWith('voice_') && vendor === 'openai' ? { id: voice } : voice,
            input: text,
            response_format: 'wav',
          });
          return { audio: Buffer.from(await response.arrayBuffer()), format: 'wav', usage };
        },
      }
    : undefined;
  return {
    llm,
    tts,
    check: async (): Promise<'voicePermission' | undefined> => {
      if (vendor === 'elevenlabs') {
        try {
          if (!Array.isArray((await json('/v2/voices?page_size=1')).voices))
            throw new ProviderError('response');
          return;
        } catch (error) {
          if (!(error instanceof ProviderError) || error.code !== 'permission') throw error;
          if (!Array.isArray(await responseJson('/v1/models'))) throw new ProviderError('response');
          return 'voicePermission';
        }
      }
      const catalog =
        vendor === 'claude'
          ? (await json('/models?limit=1')).data
          : vendor === 'gemini'
            ? (await json('/models?pageSize=1')).models
            : vendor === 'google'
              ? (await json('/voices')).voices
              : vendor === 'local'
                ? (await json('/audio/voices')).voices
                : (await json('/models')).data;
      if (!Array.isArray(catalog)) throw new ProviderError('response');
    },
  };
}
