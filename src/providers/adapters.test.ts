import { describe, expect, it, vi } from 'vitest';
import type { Vendor } from '../core/ai';
import { createProvider, providerEndpoint } from './index';

const config = (vendor: Vendor) => ({
  id: 'fixture',
  name: vendor,
  vendor,
  endpoint: vendor === 'local' ? 'http://127.0.0.1:8880/v1' : 'https://provider.example/v1',
});
const key = 'fixture-secret-123456';
const llmCases = [
  [
    'claude',
    {
      data: [{ id: 'one', capabilities: { image_input: { supported: true } } }],
      has_more: true,
      last_id: 'cursor',
    },
    { data: [{ id: 'two' }], has_more: false },
    'after_id=cursor',
    { content: [{ type: 'text', text: 'answer' }], usage: { input_tokens: 3, output_tokens: 2 } },
  ],
  [
    'gemini',
    { models: [{ name: 'models/one' }], nextPageToken: 'cursor' },
    { models: [{ name: 'models/two' }] },
    'pageToken=cursor',
    {
      candidates: [{ content: { parts: [{ text: 'answer' }] } }],
      usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 2 },
    },
  ],
  [
    'compatible',
    { data: [{ id: 'one' }], has_more: true, last_id: 'cursor' },
    { data: [{ id: 'two' }] },
    'after=cursor',
    {
      choices: [{ message: { content: 'answer' } }],
      usage: { prompt_tokens: 3, completion_tokens: 2 },
    },
  ],
  [
    'openai',
    { data: [{ id: 'one' }, { id: 'two' }] },
    undefined,
    undefined,
    {
      choices: [{ message: { content: 'answer' } }],
      usage: { prompt_tokens: 3, completion_tokens: 2 },
    },
  ],
] as const;
const generation = {
  model: 'one',
  prompt: 'Explain',
  maxTokens: 30,
  schema: { type: 'object', properties: {}, additionalProperties: false },
  media: { mime: 'image/png', base64: 'AA==' },
};
const speech = { model: 'one', text: 'Xin chào', voice: 'one', language: 'vi-VN' };

describe('recorded language model HTTP contracts', () => {
  it.each(llmCases)(
    '%s lists every page and generates with the selected model',
    async (vendor, first, second, cursor, response) => {
      const simulate = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(first));
      if (second) simulate.mockResolvedValueOnce(Response.json(second));
      simulate.mockResolvedValueOnce(Response.json(response));
      const adapter = createProvider(config(vendor), key, simulate).llm;
      expect((await adapter?.listModels())?.map((v) => v.id)).toEqual(['one', 'two']);
      if (cursor) expect(simulate.mock.calls[1]?.[0]).toContain(cursor);
      expect(await adapter?.generate(generation)).toEqual({
        text: 'answer',
        usage: { input: 3, output: 2 },
      });
      const request = simulate.mock.calls.at(-1)?.[1];
      expect(request).toMatchObject({ method: 'POST', redirect: 'error' });
      expect(request?.body).toContain('AA==');
      expect(request?.body).toContain('additionalProperties');
      expect(request?.body).not.toContain(key);
      expect(JSON.stringify(request?.headers)).toContain(key);
    },
  );

  it('stops repeated page cursors and rejects credentials echoed in a successful response', async () => {
    const fixture = { data: [{ id: 'one' }], has_more: true, last_id: 'one' };
    const simulate = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(fixture));
    const adapter = createProvider(config('claude'), key, simulate).llm;
    await expect(adapter?.listModels()).rejects.toMatchObject({ code: 'response' });
    expect(simulate).toHaveBeenCalledTimes(2);
    simulate.mockResolvedValueOnce(Response.json({ data: [{ id: key }] }));
    await expect(adapter?.listModels()).rejects.toMatchObject({ message: 'response' });
  });
});

describe('recorded speech HTTP contracts', () => {
  it('paginates ElevenLabs voices and converts character alignment to words', async () => {
    const simulate = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ voices: [{ voice_id: 'one' }], has_more: true, next_page_token: 'next' }),
      )
      .mockResolvedValueOnce(
        Response.json({
          voices: [{ voice_id: 'two', verified_languages: [{ language: 'vi' }] }],
          has_more: false,
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          audio_base64: 'YWJj',
          alignment: {
            characters: ['A', ' ', 'B'],
            character_start_times_seconds: [0, 0.2, 0.3],
            character_end_times_seconds: [0.2, 0.3, 0.6],
          },
        }),
      );
    const tts = createProvider(config('elevenlabs'), key, simulate).tts;
    expect(await tts?.listVoices()).toMatchObject([
      { id: 'one' },
      { id: 'two', languages: ['vi'] },
    ]);
    expect(simulate.mock.calls[1]?.[0]).toContain('next_page_token=next');
    expect(await tts?.synthesize(speech)).toMatchObject({
      format: 'mp3',
      words: [
        { text: 'A', startMs: 0, endMs: 200 },
        { text: 'B', startMs: 300, endMs: 600 },
      ],
    });
  });
  it.each(['google', 'openai', 'local'] as const)(
    '%s lists voices and returns audio',
    async (vendor) => {
      const catalog =
        vendor === 'google'
          ? { voices: [{ name: 'one', languageCodes: ['vi-VN'] }] }
          : vendor === 'local'
            ? { voices: ['one', { id: 'two', name: 'Two' }] }
            : { data: [] };
      const simulate = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(Response.json(catalog))
        .mockResolvedValueOnce(
          vendor === 'google' ? Response.json({ audioContent: 'YWJj' }) : new Response('abc'),
        );
      const tts = createProvider(config(vendor), key, simulate).tts;
      const voices = await tts?.listVoices();
      expect(voices?.[0]?.id).toBe(vendor === 'openai' ? 'alloy' : 'one');
      if (vendor === 'openai') expect(voices).toHaveLength(13);
      expect((await tts?.synthesize(speech))?.audio.toString()).toBe('abc');
      expect(simulate.mock.calls[1]?.[1]?.body).not.toContain(key);
    },
  );
});

it.each([
  ['claude', 'llm'],
  ['openai', 'llm'],
  ['gemini', 'llm'],
  ['compatible', 'llm'],
  ['openai', 'tts'],
  ['google', 'tts'],
  ['elevenlabs', 'tts'],
  ['local', 'tts'],
] as const)(
  '%s %s classifies auth, quota, unknown model and network without leaking upstream details',
  async (vendor, kind) => {
    const simulate = vi.fn<typeof fetch>();
    const adapter = createProvider(config(vendor), key, simulate);
    const run = () =>
      kind === 'llm' ? adapter.llm?.generate(generation) : adapter.tts?.synthesize(speech);
    for (const [status, code] of [
      [401, 'auth'],
      [429, 'quota'],
      [404, 'model'],
    ] as const) {
      simulate.mockResolvedValueOnce(Response.json({ error: { message: key } }, { status }));
      await expect(run()).rejects.toMatchObject({ code, message: code });
    }
    simulate.mockRejectedValueOnce(new Error(key));
    await expect(run()).rejects.toMatchObject({ code: 'network', message: 'network' });
  },
);

it('rejects plain remote HTTP, URL credentials and a remote local TTS host', () => {
  for (const input of [
    { ...config('compatible'), endpoint: 'http://api.example/v1' },
    { ...config('compatible'), endpoint: 'https://user:key@api.example/v1' },
    { ...config('local'), endpoint: 'https://api.example/v1' },
  ])
    expect(() => providerEndpoint(input)).toThrow('invalid');
});

it('uses xi-api-key and distinguishes an ElevenLabs voice permission restriction from an invalid key', async () => {
  const simulate = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({ detail: { status: 'missing_permissions' } }, { status: 401 }),
    )
    .mockResolvedValueOnce(Response.json([{ model_id: 'example' }]))
    .mockResolvedValueOnce(
      Response.json({ detail: { status: 'invalid_api_key' } }, { status: 401 }),
    );
  const adapter = createProvider(config('elevenlabs'), key, simulate);
  await expect(adapter.check()).resolves.toBe('voicePermission');
  expect(simulate.mock.calls[0]?.[0]).toContain('/v2/voices?page_size=1');
  expect(simulate.mock.calls[1]?.[0]).toContain('/v1/models');
  expect(simulate.mock.calls[1]?.[1]?.headers).toMatchObject({ 'xi-api-key': key });
  await expect(adapter.check()).rejects.toThrow('auth');
  expect(simulate).toHaveBeenCalledTimes(3);
});

it('orders ElevenLabs premade voices ahead of paid-library professional voices', async () => {
  const simulate = vi.fn<typeof fetch>().mockResolvedValueOnce(
    Response.json({
      voices: [
        { voice_id: 'lib-1', name: 'Library Voice', category: 'professional' },
        { voice_id: 'pre-1', name: 'Premade Voice', category: 'premade' },
      ],
      has_more: false,
    }),
  );
  const voices = await createProvider(config('elevenlabs'), key, simulate).tts?.listVoices();
  expect(voices?.map((v) => ({ id: v.id, tier: v.tier }))).toEqual([
    { id: 'pre-1', tier: 'free' },
    { id: 'lib-1', tier: 'paid' },
  ]);
});

it('lists live ElevenLabs TTS models sorted newest first (v4/v3/v2) and skips non-TTS models', async () => {
  const simulate = vi.fn<typeof fetch>().mockResolvedValueOnce(
    Response.json([
      { model_id: 'eleven_multilingual_v2', name: 'Multilingual v2', can_do_text_to_speech: true },
      { model_id: 'scribe_v1', name: 'Scribe STT', can_do_text_to_speech: false },
      { model_id: 'eleven_v3', name: 'Eleven v3', can_do_text_to_speech: true },
      { model_id: 'eleven_v4', name: 'Eleven v4', can_do_text_to_speech: true },
    ]),
  );
  const models = await createProvider(config('elevenlabs'), key, simulate).tts?.listModels?.();
  expect(models?.map((m) => m.id)).toEqual(['eleven_v4', 'eleven_v3', 'eleven_multilingual_v2']);
});
