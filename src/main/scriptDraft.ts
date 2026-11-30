import {
  socialResponse,
  formatSocialPost,
  finishedSocialPost,
  type SocialPost,
  type SocialSettings,
} from '@core/project/social';
import { saveProjectBackup } from './projectWorkspace';
import { resolveBrand, type BrandLibrary } from '../core/brand';
import { randomUUID } from 'node:crypto';
import { existsSync, copyFileSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { z } from 'zod';
import { MOTIONS } from '../core/motion';
import { TEXT_STYLES } from '../core/textStyles';
import { DEFAULT_SCENE_SUGGESTIONS, SCENE_TEMPLATE_IDS } from '../core/project/sceneTemplates';
import { ProjectSchema, PROJECT_SCHEMA_VERSION, type Project } from '../core/project/schema';
import {
  draftResponse,
  scriptBrief,
  type ScriptBrief,
  type ScriptResponse,
  type AssetRequest,
} from '../core/project/scriptDraft';
import { LIBRARY_KINDS, type LibraryAsset, type LibraryQuery } from '../core/library';
import type { LibraryStore } from '../library/store';
import { ProviderError } from '../providers';
import type { AiService } from './ai-service';
import { SCRIPT_PROMPT, SCRIPT_PROMPT_VERSION } from './scriptPrompt.v1';

export const SCRIPT_SUMMARY_LIMIT = 1800;
const styles = TEXT_STYLES.map((style) => style.name);
const maxOutput = 12_000;
const pickOutput = 600;
const pickInput = 18_000;
const providerSchema = (schema: z.ZodType) => z.toJSONSchema(schema, { target: 'draft-7' });
const tokens = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
const factPattern =
  /\p{N}+(?:[.,:/-]\p{N}+)*(?:[ \u00a0]?(?:%|‰|[₫$€]|tỷ(?!\p{L})|triệu(?!\p{L})|billion\b|million\b|thousand\b))?|[“"]([^”"\n]+)[”"]|‘([^’\n]+)’/giu;
const facts = (text: string) =>
  [...text.matchAll(factPattern)].map((m) =>
    (m[1] ?? m[2] ?? m[0]).trim().normalize('NFC').toLowerCase(),
  );

export function sourceIssues(
  scene: Pick<ScriptResponse['scenes'][number], 'title' | 'narration' | 'onScreen' | 'claims'>,
  brief: { sources: { id?: string; title: string; content: string }[] },
) {
  const byId = new Map(brief.sources.map((s, i) => [s.id ?? `source-${i + 1}`, s]));
  const supported = new Set<string>();
  const issues: string[] = [];
  for (const { value, sourceId } of scene.claims) {
    const source = byId.get(sourceId);
    const evidence = source
      ? new Set(facts(`${source.title} ${source.content}`))
      : new Set<string>();
    const values = facts(value);
    const literal = value.trim().normalize('NFC').toLowerCase();
    if (source && values.length && values.every((v) => evidence.has(v))) {
      values.forEach((v) => supported.add(v));
    } else if (
      source &&
      !values.length &&
      facts(scene.onScreen + '\n' + scene.narration + '\n' + scene.title).includes(literal) &&
      source.content.normalize('NFC').toLowerCase().includes(literal)
    ) {
      supported.add(literal);
    } else {
      issues.push(value);
    }
  }
  for (const value of facts([scene.title, scene.narration, scene.onScreen].join('\n')))
    if (!supported.has(value)) issues.push(value);
  return [...new Set(issues)];
}

export function candidatesFor(store: LibraryStore, request: AssetRequest) {
  const kinds =
    request.kind === 'visual'
      ? [...LIBRARY_KINDS.filter((k) => ['image', 'svg', 'map'].includes(k))]
      : [request.kind];
  const categories = store
    .categories()
    .filter((c) =>
      [c.path, c.slug, c.vi, c.en].some(
        (name) => tokens(name).join(' ') === tokens(request.category).join(' '),
      ),
    );
  const query: LibraryQuery = {
    kinds,
    text: request.description,
    labels: request.tags,
    trash: false,
  };
  if (categories.length === 1) query.categoryId = categories[0]?.id;
  const result = store.candidates(query).items;
  return result.length || !request.tags.length
    ? result
    : store.candidates({ ...query, labels: [] }).items;
}

const pickResponse = z.object({
  choices: z.array(z.object({ slot: z.string(), assetId: z.number().int() })).max(6),
});
const read = <T>(schema: z.ZodType<T>, text: string) => {
  try {
    return schema.parse(JSON.parse(text)) as T;
  } catch {
    return undefined;
  }
};
const score = (request: AssetRequest, asset: LibraryAsset) => {
  const wanted = new Set(tokens([request.description, ...request.tags].join(' ')));
  return new Set(
    tokens(
      [asset.name, asset.description, ...asset.labels.vi, ...asset.labels.en].join(' '),
    ).filter((t) => wanted.has(t)),
  ).size;
};

// The allowance covers the bounded library summary, instruction/schema text and the repair note.
const inputAllowance = (brief: ScriptBrief) => Buffer.byteLength(JSON.stringify(brief)) + 28_000;
export function scriptQuote(
  ai: Pick<AiService, 'quoteScript'>,
  input: unknown,
  social?: SocialSettings,
) {
  const brief = scriptBrief.parse(input);
  const sections = Math.ceil(brief.seconds / 120);
  return ai.quoteScript(
    sections * (3 * inputAllowance(brief) + pickInput) + (social?.enabled ? 9000 : 0),
    sections * (3 * maxOutput + pickOutput) + (social?.enabled ? 3 * postTokens(social) : 0),
  );
}

const postTokens = (settings: SocialSettings) => settings.platforms.length * 1800;
const postPrompt = (settings: SocialSettings) =>
  `Write one post for each requested platform. Return platform, title, body, hashtags and claims with sourceId for each verifiable number or quote. Use only supplied facts. Preferences: ${JSON.stringify(settings)}`;
export function checkedPosts(
  raw: z.infer<typeof socialResponse>,
  settings: SocialSettings,
  brief: Parameters<typeof sourceIssues>[1],
): SocialPost[] {
  const byPlatform = new Map(raw.map((post) => [post.platform, post]));
  if (
    byPlatform.size !== raw.length ||
    !settings.platforms.every((platform) => byPlatform.has(platform)) ||
    raw.length !== settings.platforms.length
  )
    throw new ProviderError('response');
  return settings.platforms.map((platform) => {
    const edited = formatSocialPost(byPlatform.get(platform)!, settings);
    const issues = sourceIssues(
      { title: edited.title, narration: edited.body, onScreen: '', claims: edited.claims },
      brief,
    );
    return finishedSocialPost.parse({ ...edited, issues });
  });
}
export const postOutputSchema = z.object({ posts: socialResponse });
export function postRequest(project: Project, settings: SocialSettings) {
  const prompt =
    postPrompt(settings) +
    '\n' +
    JSON.stringify({
      title: project.meta.title,
      sources: project.sources,
      scenes: project.script.scenes
        .map((scene) => scene.narration)
        .join(' ')
        .slice(0, 16000),
    });
  const maxTokens = postTokens(settings);
  const schema = providerSchema(postOutputSchema);
  return {
    prompt,
    maxTokens,
    schema,
    bytes: Buffer.byteLength(prompt) + Buffer.byteLength(JSON.stringify(schema)) + 1000,
  };
}

async function generateSection(
  input: unknown,
  store: LibraryStore,
  ai: Pick<AiService, 'generateFor'>,
  section?: { index: number; count: number; previous: string },
  social?: SocialSettings,
) {
  const brief = scriptBrief.parse(input);
  const images = (brief.imageIds ?? []).map((id) => store.get(id));
  if (images.some((a) => a.review !== 'approved' || !['svg', 'image'].includes(a.kind)))
    throw new ProviderError('invalid');
  if (
    brief.attachments?.some(
      (a) => !existsSync(join(store.root, '..', 'cache', 'brief-images', a.id + '.png')),
    )
  )
    throw new ProviderError('invalid');
  const sourceData = brief.sources.map((s, i) => ({ ...s, id: `source-${i + 1}` }));
  const data = JSON.stringify({
    brief: { ...brief, sources: sourceData },
    suppliedImages: images.map(({ id, name }) => ({ id, name: name.slice(0, 100) })),
    templates: SCENE_TEMPLATE_IDS,
    suggestedTemplates: DEFAULT_SCENE_SUGGESTIONS.find((pack) => pack.id === brief.field)
      ?.templates,
    effects: Object.keys(MOTIONS),
    textStyles: styles,
    librarySummary: store.summary(SCRIPT_SUMMARY_LIMIT),
  });
  const continuation = section
    ? `\nSection ${section.index + 1} of ${section.count}. Continue the topic without repeating earlier explanations. Previous narration: ${section.previous.slice(0, 300)}`
    : '';
  const postSettings = social?.enabled ? social : undefined;
  const responseSchema = postSettings
    ? draftResponse.extend({ posts: socialResponse })
    : draftResponse;
  const basePrompt = `${SCRIPT_PROMPT_VERSION}\n${SCRIPT_PROMPT}${continuation}${postSettings ? '\n' + postPrompt(postSettings) : ''}\nSCRIPT_BRIEF_JSON\n${data}`;
  let latest: ScriptResponse | undefined;
  let issues: string[][] = [];
  let posts: SocialPost[] | undefined;
  let correction = '';
  async function ask(prompt: string, schema: z.ZodType, maxTokens: number) {
    const bytes =
      Buffer.byteLength(prompt) + Buffer.byteLength(JSON.stringify(providerSchema(schema))) + 1000;
    if (
      bytes >
      (schema === pickResponse ? pickInput : inputAllowance(brief) + (postSettings ? 3000 : 0))
    )
      throw new ProviderError('invalid');
    return ai.generateFor('script', { prompt, schema: providerSchema(schema), maxTokens }, bytes);
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = read(
      responseSchema,
      (
        await ask(
          basePrompt + correction,
          responseSchema,
          maxOutput + (postSettings ? postTokens(postSettings) : 0),
        )
      ).text,
    );
    const validStructure =
      result &&
      result.scenes[0]?.template === 'hook' &&
      result.scenes.at(-1)?.template === 'closing' &&
      result.scenes.reduce((seconds, scene) => seconds + scene.seconds, 0) === brief.seconds &&
      result.scenes.every(
        (scene) =>
          styles.includes(scene.textStyle) && scene.cues.every((cue) => cue.at < scene.seconds),
      );
    if (!result || !validStructure) {
      correction =
        '\nRepair: return valid JSON, exact total duration, hook first, closing last, known text styles and cues within scenes.';
      continue;
    }
    if (postSettings) {
      try {
        posts = checkedPosts(postOutputSchema.parse(result).posts, postSettings, brief);
      } catch {
        correction = '\nRepair: return exactly one entry per requested platform.';
        continue;
      }
    }
    latest = result;
    issues = result.scenes.map((scene) => sourceIssues(scene, brief));
    if (!issues.some((list) => list.length)) break;
    correction =
      '\nRepair: remove unsupported numbers or quotations, or cite supplied evidence for them. Unsupported values: ' +
      JSON.stringify(issues.flat()).slice(0, 2500);
  }
  if (!latest) throw new ProviderError('response');
  let visualIndex = 0;
  const slots = new Map<string, LibraryAsset[]>();
  const selected = latest.scenes.map((scene, i) =>
    scene.requests.map((request, j) => {
      if (request.kind === 'visual' && images.length) return images[visualIndex++ % images.length];
      const ranked = candidatesFor(store, request)
        .map((asset) => ({ asset, score: score(request, asset) }))
        .sort((a, b) => b.score - a.score);
      const best = ranked[0];
      if (!best) return undefined;
      const tied = ranked.filter((entry) => entry.score === best.score).map((entry) => entry.asset);
      if (tied.length > 1) slots.set(`${i}:${j}`, tied);
      return best.asset;
    }),
  );
  const shortlist: { slot: string; options: { id: number; description: string }[] }[] = [];
  let remaining = 12;
  for (const [slot, assets] of slots) {
    if (remaining < 2) break;
    const options = assets.slice(0, remaining).map((asset) => ({
      id: asset.id,
      description: `${asset.name}: ${asset.description}`.slice(0, 200),
    }));
    shortlist.push({ slot, options });
    remaining -= options.length;
  }
  if (shortlist.length) {
    const requests = shortlist.map(({ slot, options }) => {
      const [i, j] = slot.split(':').map(Number);
      return { slot, options, request: latest?.scenes[i!]?.requests[j!] };
    });
    try {
      const response = await ask(
        'PICK_ASSETS_JSON\nChoose one ID per slot only from its options.\n' +
          JSON.stringify(requests),
        pickResponse,
        pickOutput,
      );
      for (const choice of read(pickResponse, response.text)?.choices ?? []) {
        const asset = slots.get(choice.slot)?.find((a) => a.id === choice.assetId);
        if (
          !asset ||
          !shortlist.find((s) => s.slot === choice.slot)?.options.some((v) => v.id === asset.id)
        )
          continue;
        const [i, j] = choice.slot.split(':').map(Number);
        if (selected[i!]) selected[i!]![j!] = asset;
      }
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      // Retrieval already produced a deterministic local choice for every tied slot.
    }
  }
  const scenes = latest.scenes.map((scene, i) => ({
    ...scene,
    issues: issues[i] ?? [],
    matches: (selected[i] ?? []).map((asset) =>
      asset ? { id: asset.id, name: asset.name.slice(0, 300) } : null,
    ),
  }));
  return {
    brief,
    posts,
    title: latest.title,
    scenes,
    assets: [...images, ...selected.flat().filter((a): a is LibraryAsset => Boolean(a))],
  };
}

export async function generateScript(
  input: unknown,
  store: LibraryStore,
  ai: Pick<AiService, 'generateFor'>,
  social?: SocialSettings,
) {
  const brief = scriptBrief.parse(input);
  const count = Math.ceil(brief.seconds / 120);
  if (count === 1) return generateSection(brief, store, ai, undefined, social);
  const scenes = [];
  const assets = [];
  let previous = '';
  let posts: SocialPost[] | undefined;
  const duration = Math.floor(brief.seconds / count);
  for (let index = 0; index < count; index++) {
    const result = await generateSection(
      {
        ...brief,
        seconds: duration + Number(index < brief.seconds % count),
      },
      store,
      ai,
      { index, count, previous },
      index === count - 1 ? social : undefined,
    );
    if (result.posts) posts = result.posts;
    scenes.push(...result.scenes);
    assets.push(...result.assets);
    previous = result.scenes.at(-1)?.narration ?? '';
  }
  return { brief, title: brief.topic, scenes, assets, posts };
}

export function scriptDraftPath(dataDir: string, mock: boolean, id: string, createdAt: string) {
  return join(
    dataDir,
    mock ? 'demo-projects' : 'projects',
    `${createdAt.slice(0, 10)}_script-${id}`,
    'project.json',
  );
}

export function saveScriptDraft(
  dataDir: string,
  store: LibraryStore,
  result: Awaited<ReturnType<typeof generateScript>>,
  mock: boolean,
  brands?: BrandLibrary,
  costUsd?: number,
  identity?: { id: string; createdAt: string },
) {
  const id = identity?.id ?? randomUUID();
  const now = identity?.createdAt ?? new Date().toISOString();
  const folder = dirname(scriptDraftPath(dataDir, mock, id, now));
  const unique = new Map(result.assets.map((asset) => [asset.id, asset]));
  const { sources, ...brief } = result.brief;
  const project = ProjectSchema.parse({
    schemaVersion: PROJECT_SCHEMA_VERSION,
    meta: {
      costUsd,
      id,
      title: result.title,
      createdAt: now,
      updatedAt: now,
      demo: mock,
      mock,
      language: brief.language,
    },
    sources: sources.map((source, i) => ({
      id: `source-${i + 1}`,
      kind: 'fact',
      title: source.title,
      content: source.content,
      url: source.source || null,
    })),
    script: {
      status: 'draft',
      brief,
      promptVersion: SCRIPT_PROMPT_VERSION,
      posts: result.posts,
      scenes: result.scenes.map((scene, i) => ({
        id: `scene-${i + 1}`,
        title: scene.title,
        narration: scene.narration,
        sourceIds: [
          ...new Set(
            scene.claims.filter((c) => !scene.issues.includes(c.value)).map((c) => c.sourceId),
          ),
        ],
        draft: scene,
      })),
    },
    timeline: { fps: 30, durationInFrames: brief.seconds * 30, tracks: [] },
    settings: { format: brief.format ?? '9:16', brand: resolveBrand(brands, brief.brandId) },
    assets: [...unique.values()].map((asset) => ({
      id: `library-${asset.id}`,
      type:
        asset.kind === 'svg' || asset.path.endsWith('.svg')
          ? 'svg'
          : ['image', 'map'].includes(asset.kind)
            ? 'image'
            : 'audio',
      file: `assets/${asset.id}-${basename(asset.path)}`,
      name: asset.name,
      source: asset.source,
      license: asset.license,
    })),
  });
  for (const attachment of brief.attachments ?? [])
    project.assets.push({
      id: 'input-' + attachment.id,
      type: 'image',
      name: attachment.name,
      file: 'assets/' + attachment.id + '.png',
      source: 'user',
      license: '',
    });
  const staging = folder + '.partial';
  try {
    rmSync(staging, { recursive: true, force: true });
    mkdirSync(join(staging, 'assets'), { recursive: true });
    for (const asset of project.assets) {
      const original = unique.get(Number(asset.id.slice(8)));
      if (asset.id.startsWith('input-'))
        copyFileSync(
          join(dataDir, 'cache', 'brief-images', basename(asset.file)),
          join(staging, asset.file),
        );
      else if (original) copyFileSync(join(store.root, original.path), join(staging, asset.file));
    }
    saveProjectBackup(join(staging, 'project.json'), project);
    writeFileSync(
      join(staging, 'run-log.jsonl'),
      JSON.stringify({
        time: now,
        event: 'script draft generated',
        mock,
        promptVersion: SCRIPT_PROMPT_VERSION,
        posts: result.posts,
      }) + '\n',
      { flag: 'wx' },
    );
    renameSync(staging, folder);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  return {
    folder,
    projectFile: join(folder, 'project.json'),
    title: result.title,
    scenes: result.scenes,
    mock,
  };
}
