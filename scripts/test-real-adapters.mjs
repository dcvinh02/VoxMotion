// Gated real-API adapter check for B6.3. Refuses to run unless VOXMOTION_REAL_API=1.
// Never reads, decrypts directly, or prints API keys; delegates exclusively to AiService + safeStorage.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

if (process.env.VOXMOTION_REAL_API !== '1') {
  console.error('Real API tests are disabled by default. Set VOXMOTION_REAL_API=1 to run.');
  process.exit(1);
}

const dir = mkdtempSync(join(tmpdir(), 'vox-real-adapters-'));
try {
  const aiServicePath = JSON.stringify(resolve('src/main/ai-service.ts'));
  const scriptDraftPath = JSON.stringify(resolve('src/core/project/scriptDraft.ts'));
  const artworkPath = JSON.stringify(resolve('src/main/artwork.ts'));

  const entry = join(dir, 'entry.ts');
  writeFileSync(
    entry,
    `import { app, safeStorage } from 'electron';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { z } from 'zod';
import { AiService } from ${aiServicePath};
import { draftResponse } from ${scriptDraftPath};
import { gradeSchema } from ${artworkPath};

app.setName('VoxMotion');

function makeSamplePng(): string {
  const png = new PNG({ width: 32, height: 32 });
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const idx = (32 * y + x) << 2;
      const circle = (x - 16) ** 2 + (y - 16) ** 2 < 100;
      png.data[idx] = circle ? 245 : 238;
      png.data[idx + 1] = circle ? 197 : 232;
      png.data[idx + 2] = circle ? 24 : 220;
      png.data[idx + 3] = 255;
    }
  }
  return PNG.sync.write(png).toString('base64');
}

void app.whenReady().then(async () => {
  let exitCode = 0;
  try {
    const httpErrors: { status: number; endpoint: string; body: string }[] = [];
    const elevenVoiceMeta: { id: string; name: string; category?: string }[] = [];
    const ai = new AiService(
      join(app.getPath('userData'), 'ai.json'),
      {
        available: () => safeStorage.isEncryptionAvailable(),
        encrypt: (k) => safeStorage.encryptString(k),
        decrypt: (b) => safeStorage.decryptString(b),
      },
      undefined,
      async (url, init) => {
        const res = await fetch(url, init);
        const u = String(url);
        if (res.ok && u.includes('api.elevenlabs.io/v2/voices')) {
          const clone = res.clone();
          const data = (await clone.json().catch(() => ({}))) as {
            voices?: { voice_id?: string; name?: string; category?: string }[];
          };
          for (const v of data.voices ?? []) {
            if (v.voice_id) {
              elevenVoiceMeta.push({
                id: v.voice_id,
                name: v.name ?? v.voice_id,
                category: v.category,
              });
            }
          }
        }
        if (!res.ok) {
          const clone = res.clone();
          const body = await clone.text().catch(() => '');
          httpErrors.push({
            status: res.status,
            endpoint: u.split('?')[0] ?? '',
            body: body.slice(0, 800),
          });
        }
        return res;
      },
    );

    const state = ai.state();
    const configured = state.providers.filter((p) => p.hasKey);
    if (!configured.length) {
      console.error('No configured providers with keys found in app profile.');
      process.exitCode = 1;
      return;
    }

    const report: Record<string, unknown> = {
      spentBeforeUsd: state.spent,
      configured: configured.map((p) => ({ name: p.name, vendor: p.vendor })),
      checks: {},
    };

    const samplePng = makeSamplePng();

    for (const p of configured) {
      if (['openai', 'claude', 'gemini', 'compatible'].includes(p.vendor)) {
        const model =
          state.routes.script?.provider === p.id
            ? state.routes.script.model
            : p.vendor === 'openai'
              ? 'gpt-4o'
              : '';
        const t0 = Date.now();
        const models = await ai.list(p.id, 'models', true);
        const listMs = Date.now() - t0;
        const chosenModel = model || models[0]?.id || '';

        const plain = await ai
          .generate(p.id, { model: chosenModel, prompt: 'Reply with exactly the word OK.', maxTokens: 16 }, 60)
          .catch((e) => ({ error: String(e) }));

        const gradeJson = await ai
          .generate(
            p.id,
            {
              model: chosenModel,
              prompt: 'Rate this simple 32x32 yellow circle on cream background from 0 to 100 and give brief feedback.',
              schema: z.toJSONSchema(gradeSchema) as Record<string, unknown>,
              maxTokens: 120,
              media: { mime: 'image/png', base64: samplePng },
            },
            600,
          )
          .then((r) => ({ ok: true, usage: r.usage, parsed: gradeSchema.parse(JSON.parse(r.text)) }))
          .catch((e) => ({ error: String(e) }));

        const draftJsonSchema = z.toJSONSchema(draftResponse, { target: 'draft-7' }) as Record<
          string,
          unknown
        >;
        const draftJson = await ai
          .generate(
            p.id,
            {
              model: chosenModel,
              prompt:
                'Return a valid 2-scene 6-second Vietnamese explainer JSON about water boiling. Scene 1 template=hook seconds=3, Scene 2 template=closing seconds=3. textStyle=ink. No numbers or quotes in text, claims=[], requests=[], cues=[], effects=[].',
              schema: draftJsonSchema,
              maxTokens: 700,
            },
            1500,
          )
          .then((r) => ({ ok: true, usage: r.usage, sceneCount: draftResponse.parse(JSON.parse(r.text)).scenes.length }))
          .catch((e) => ({ error: String(e) }));

        if ('error' in plain || 'error' in gradeJson || 'error' in draftJson || !models.length) {
          exitCode = 1;
        }
        (report.checks as Record<string, unknown>)[p.vendor + '_llm'] = {
          model: chosenModel,
          modelCount: models.length,
          listMs,
          modelCapabilities: models.find((m) => m.id === chosenModel),
          plain,
          gradeJson,
          draftJson,
        };
      }

      if (['openai', 'elevenlabs', 'google', 'local'].includes(p.vendor)) {
        const t0 = Date.now();
        const voices = await ai.list(p.id, 'voices', true);
        const listMs = Date.now() - t0;
        const isEleven = p.vendor === 'elevenlabs';
        const premadeEleven = elevenVoiceMeta.find((v) => v.category === 'premade');
        const voice = isEleven
          ? (premadeEleven?.id ?? voices[0]?.id ?? '')
          : p.vendor === 'openai'
            ? 'alloy'
            : (voices[0]?.id ?? '');
        const model = isEleven ? 'eleven_multilingual_v2' : p.vendor === 'openai' ? 'tts-1' : 'default';

        const speech = await ai
          .synthesize(p.id, {
            model,
            voice,
            language: 'vi',
            text: 'Xin chào, đây là kiểm tra giọng đọc tiếng Việt của VoxMotion.',
          })
          .then((r) => ({
            ok: true,
            format: r.format,
            bytes: r.audio.length,
            magicHex: r.audio.subarray(0, 4).toString('hex'),
            wordCount: r.words?.length ?? 0,
            sampleWords: r.words?.slice(0, 6),
            usage: r.usage,
          }))
          .catch((e) => ({ error: String(e) }));

        if ('error' in speech || !voices.length || (speech.ok && speech.bytes < 1000)) {
          exitCode = 1;
        }
        (report.checks as Record<string, unknown>)[p.vendor + '_tts'] = {
          model,
          voice,
          voiceName: voices.find((v) => v.id === voice)?.name,
          voiceCount: voices.length,
          listMs,
          ...(isEleven
            ? {
                categoriesSummary: elevenVoiceMeta.reduce<Record<string, number>>((acc, v) => {
                  const k = v.category ?? 'unknown';
                  acc[k] = (acc[k] ?? 0) + 1;
                  return acc;
                }, {}),
                premadeSample: elevenVoiceMeta.filter((v) => v.category === 'premade').slice(0, 8),
              }
            : {}),
          speech,
        };
      }
    }

    report.spentAfterUsd = ai.state().spent;
    report.deltaUsd = Number((ai.state().spent - state.spent).toFixed(6));
    if (httpErrors.length) report.httpErrors = httpErrors;
    console.log(JSON.stringify(report, null, 2));
  } catch (err) {
    console.error('FATAL:', err);
    exitCode = 1;
  } finally {
    app.exit(exitCode);
  }
});
`,
  );

  const outfile = join(dir, 'bundle.cjs');
  await build({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['electron'],
    nodePaths: [resolve('node_modules')],
    outfile,
  });

  const res = spawnSync('./node_modules/.bin/electron', [outfile], {
    encoding: 'utf8',
    timeout: 120_000,
  });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  process.exitCode = res.status ?? 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
