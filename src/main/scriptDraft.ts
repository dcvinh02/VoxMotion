import { randomUUID } from 'node:crypto';
import { existsSync, copyFileSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { z } from 'zod';
import { MOTIONS } from '../core/motion';
import { TEXT_STYLES } from '../core/textStyles';
import { DEFAULT_SCENE_SUGGESTIONS, SCENE_TEMPLATE_IDS } from '../core/project/sceneTemplates';
import { ProjectSchema, PROJECT_SCHEMA_VERSION } from '../core/project/schema';
import {
  draftResponse,
  SCENE_COMPLEXITY_LAYERS,
  scriptBrief,
  strictDraftResponse,
  type ScriptBrief,
  type ScriptResponse,
  type AssetRequest,
  type SceneDirectorPlan,
  type SceneDirectorReport,
} from '../core/project/scriptDraft';
import {
  curateSceneAssets,
  mergeDirectorReports,
  planSceneDirection,
} from '../core/project/visualDirector';
import { LIBRARY_KINDS, type LibraryAsset, type LibraryQuery } from '../core/library';
import { modelAvailable, semanticSearch } from '../library/semantic';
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
const rangePattern = /(\p{N}+)\s*(?:[-–—]|đến|tới|to)\s*(\p{N}+)/giu;
const facts = (text: string) =>
  [...text.matchAll(factPattern)].map((m) =>
    (m[1] ?? m[2] ?? m[0]).trim().normalize('NFC').toLowerCase(),
  );
const expandedFacts = (text: string) => {
  const out = new Set(facts(text));
  for (const m of text.matchAll(rangePattern)) {
    const a = m[1]!.toLowerCase(),
      b = m[2]!.toLowerCase();
    out.add(`${a}-${b}`);
    out.add(a);
    out.add(b);
  }
  return out;
};

export function sourceIssues(
  scene: Pick<ScriptResponse['scenes'][number], 'title' | 'narration' | 'onScreen' | 'claims'>,
  brief: { sources: { id?: string; title: string; content: string }[] },
) {
  const byId = new Map(brief.sources.map((s, i) => [s.id ?? `source-${i + 1}`, s]));
  const supported = new Set<string>();
  const issues: string[] = [];
  const sceneText = [scene.title, scene.narration, scene.onScreen].join('\n');
  const sceneFacts = facts(sceneText);
  for (const { value, sourceId } of scene.claims) {
    const source = byId.get(sourceId);
    const evidence = source
      ? expandedFacts(`${source.title} ${source.content}`)
      : new Set<string>();
    const values = facts(value);
    const literal = value.trim().normalize('NFC').toLowerCase();
    if (source && values.length && values.every((v) => evidence.has(v))) {
      values.forEach((v) => supported.add(v));
      for (const m of value.matchAll(rangePattern)) {
        supported.add(`${m[1]!.toLowerCase()}-${m[2]!.toLowerCase()}`);
        supported.add(m[1]!.toLowerCase());
        supported.add(m[2]!.toLowerCase());
      }
    } else if (
      source &&
      !values.length &&
      sceneFacts.includes(literal) &&
      source.content.normalize('NFC').toLowerCase().includes(literal)
    ) {
      supported.add(literal);
    } else if (values.length || sceneFacts.includes(literal)) {
      issues.push(value);
    }
  }
  for (const value of sceneFacts) if (!supported.has(value)) issues.push(value);
  return [...new Set(issues)];
}

const cleanCategory = (raw: string) => raw.replace(/^[\s[\]()]+|[\s[\]()]+$/g, '').trim();

const GEO_HINT =
  /\b(map|maps|bản đồ|vietnam|việt nam|country|quốc gia|world|thế giới|province|tỉnh|city|thành phố|travel|du lịch|route|hành trình|port|cảng|island|đảo)\b/iu;

function isMapAsset(asset: LibraryAsset): boolean {
  return asset.kind === 'map' || /\b(map|bản đồ|vietnam|việt nam)\b/iu.test(asset.name);
}

function isBackgroundAsset(asset: LibraryAsset, bgCategoryIds: ReadonlySet<number>): boolean {
  return (
    bgCategoryIds.has(asset.categoryId) ||
    /^(nền\b|background\b|backdrop\b)/iu.test(asset.name.trim())
  );
}

function approvedVisuals(store: LibraryStore, geoBrief: boolean): LibraryAsset[] {
  const allowed = new Set<LibraryAsset['kind']>(
    geoBrief ? ['svg', 'image', 'map'] : ['svg', 'image'],
  );
  const out: LibraryAsset[] = [];
  for (const asset of store.assets()) {
    if (asset.review !== 'approved' || !allowed.has(asset.kind)) continue;
    if (!geoBrief && isMapAsset(asset)) continue;
    out.push(asset);
  }
  return out;
}

export interface LibraryCatalogSummary {
  backgrounds?: string;
  visuals?: string;
  sfx?: string;
  music?: string;
}

function joinBounded(entries: string[], maxChars: number): string {
  const parts: string[] = [];
  let length = 0;
  for (const entry of entries) {
    if (!entry) continue;
    const sep = parts.length ? 3 : 0;
    if (length + entry.length + sep > maxChars) break;
    parts.push(entry);
    length += entry.length + sep;
  }
  return parts.join(' · ');
}

export function buildLibraryCatalog(
  store: LibraryStore,
  brief: ScriptBrief,
  geoBrief: boolean,
): LibraryCatalogSummary | undefined {
  const categories = store.categories();
  const catById = new Map(categories.map((c) => [c.id, c]));
  const bgCategoryIds = new Set(
    categories
      .filter((c) => c.slug === 'backgrounds' || c.path.endsWith('/backgrounds'))
      .map((c) => c.id),
  );
  const queryText = [
    brief.topic,
    brief.purpose,
    ...brief.sources.map((s) => `${s.title} ${s.content}`),
  ].join(' ');
  const queryTokens = new Set(tokens(queryText));
  const rankAsset = (asset: LibraryAsset, order: number) => {
    const nameToks = tokens([asset.name, ...asset.labels.vi, ...asset.labels.en].join(' '));
    const descToks = tokens(asset.description);
    const primary = new Set(nameToks.filter((t) => queryTokens.has(t))).size;
    const secondary = new Set(descToks.filter((t) => queryTokens.has(t))).size;
    return { asset, score: primary * 3 + secondary, order };
  };

  const all = approvedVisuals(store, geoBrief);
  const bgAssets = all
    .filter((a) => isBackgroundAsset(a, bgCategoryIds))
    .map(rankAsset)
    .sort((a, b) => b.score - a.score || a.order - b.order);
  const fgAssets = all
    .filter((a) => !isBackgroundAsset(a, bgCategoryIds))
    .map(rankAsset)
    .sort((a, b) => b.score - a.score || a.order - b.order);

  // Backgrounds: topic-matched first, then calm paper/editorial backdrops.
  const chosenBgs: LibraryAsset[] = [];
  const seenBg = new Set<number>();
  const addBg = (asset: LibraryAsset) => {
    if (seenBg.has(asset.id) || chosenBgs.length >= 14) return;
    seenBg.add(asset.id);
    chosenBgs.push(asset);
  };
  for (const row of bgAssets) if (row.score > 0 && chosenBgs.length < 8) addBg(row.asset);
  for (const row of bgAssets) {
    if (chosenBgs.length >= 14) break;
    if (/giay|paper|cream|kraft|linen|editorial|sky|cloud|nature/iu.test(row.asset.name))
      addBg(row.asset);
  }
  for (const row of bgAssets) addBg(row.asset);

  // Foreground visuals: topic-matched first, then core Vox editorial slugs.
  const chosenFg: LibraryAsset[] = [];
  const seenFg = new Set<number>();
  const addFg = (asset: LibraryAsset) => {
    if (seenFg.has(asset.id) || chosenFg.length >= 34) return;
    seenFg.add(asset.id);
    chosenFg.push(asset);
  };
  for (const row of fgAssets) if (row.score > 0 && chosenFg.length < 22) addFg(row.asset);
  const editorialSlugs = new Set(['symbols', 'charts', 'science', 'nature', 'objects', 'people']);
  for (const row of fgAssets) {
    if (chosenFg.length >= 34) break;
    const slug = catById.get(row.asset.categoryId)?.slug ?? '';
    if (editorialSlugs.has(slug)) addFg(row.asset);
  }

  // Crisp SFX & music catalog so the AI requests real available sound categories/tracks.
  const approvedSfx = [...store.assets('sfx')].filter((a) => a.review === 'approved');
  const sfxEntries: string[] = [];
  const seenSfxSlug = new Set<string>();
  for (const asset of approvedSfx) {
    const slug = catById.get(asset.categoryId)?.slug ?? '';
    const key = slug || asset.name.toLowerCase();
    if (seenSfxSlug.has(key)) continue;
    seenSfxSlug.add(key);
    sfxEntries.push(slug ? `${asset.name} [${slug}]` : asset.name);
    if (sfxEntries.length >= 12) break;
  }

  const approvedMusic = [...store.assets('music')].filter((a) => a.review === 'approved');
  const musicEntries = approvedMusic.slice(0, 8).map((asset) => {
    const slug = catById.get(asset.categoryId)?.slug ?? '';
    return slug ? `${asset.name} [${slug}]` : asset.name;
  });

  const summary: LibraryCatalogSummary = {};
  const backgrounds = joinBounded(
    chosenBgs.map((a) => a.name),
    550,
  );
  const visuals = joinBounded(
    chosenFg.map((a) => {
      const slug = catById.get(a.categoryId)?.slug ?? '';
      return slug ? `${a.name} [${slug}]` : a.name;
    }),
    1200,
  );
  const sfx = joinBounded(sfxEntries, 360);
  const music = joinBounded(musicEntries, 300);

  if (backgrounds) summary.backgrounds = backgrounds;
  if (visuals) summary.visuals = visuals;
  if (sfx) summary.sfx = sfx;
  if (music) summary.music = music;
  return Object.keys(summary).length ? summary : undefined;
}

export function candidatesFor(store: LibraryStore, request: AssetRequest, topicContext = '') {
  const geoTopic = GEO_HINT.test(
    `${topicContext} ${request.category} ${request.description} ${request.tags.join(' ')}`,
  );
  const kinds =
    request.kind === 'visual'
      ? [
          ...LIBRARY_KINDS.filter((k) =>
            (geoTopic ? ['image', 'svg', 'map'] : ['image', 'svg']).includes(k),
          ),
        ]
      : [request.kind];
  const cleanedCat = cleanCategory(request.category);
  const categories = cleanedCat
    ? store
        .categories()
        .filter((c) =>
          [c.path, c.slug, c.vi, c.en].some(
            (name) => tokens(name).join(' ') === tokens(cleanedCat).join(' '),
          ),
        )
        .filter((c) => request.kind !== 'music' || c.path.startsWith('audio/music'))
    : [];
  const combinedText = [request.description, ...request.tags].join(' ').trim();
  const query: LibraryQuery = {
    kinds,
    text: request.description,
    labels: request.tags,
    trash: false,
  };
  if (categories.length === 1) query.categoryId = categories[0]?.id;
  const filterRelevant = (items: LibraryAsset[]) => {
    if (request.kind !== 'visual') return items;
    const bgIds = new Set(
      store
        .categories()
        .filter((c) => c.slug === 'backgrounds' || c.path.endsWith('/backgrounds'))
        .map((c) => c.id),
    );
    const wantsBg = request.role === 'background' || cleanedCat.toLowerCase() === 'backgrounds';
    let filtered = geoTopic ? items : items.filter((a) => !isMapAsset(a));
    if (wantsBg) {
      const onlyBg = filtered.filter((a) => isBackgroundAsset(a, bgIds));
      if (onlyBg.length) filtered = onlyBg;
    } else {
      const onlyFg = filtered.filter((a) => !isBackgroundAsset(a, bgIds));
      if (onlyFg.length) filtered = onlyFg;
    }
    return filtered;
  };

  let result = filterRelevant(store.candidates(query).items);
  if (!result.length && request.tags.length)
    result = filterRelevant(store.candidates({ ...query, text: combinedText, labels: [] }).items);
  if (!result.length && query.categoryId !== undefined) {
    const { categoryId: _drop, ...withoutCategory } = query;
    result = filterRelevant(store.candidates(withoutCategory).items);
    if (!result.length && request.tags.length)
      result = filterRelevant(
        store.candidates({ ...withoutCategory, text: combinedText, labels: [] }).items,
      );
  }
  if (!result.length && request.kind === 'visual') {
    for (const tag of request.tags) {
      if (!tag.trim()) continue;
      const byTag = filterRelevant(store.candidates({ kinds, text: tag, trash: false }).items);
      if (byTag.length) {
        result = byTag;
        break;
      }
    }
  }
  if (
    !result.length &&
    (request.kind === 'music' || request.kind === 'ambience' || request.kind === 'sfx')
  )
    result = store.candidates({ kinds, trash: false }).items;
  return result;
}

const pickResponse = z.object({
  choices: z.array(z.object({ slot: z.string(), assetId: z.number().int() })).max(6),
});
const read = <T>(schema: z.ZodType<T>, text: string) => {
  try {
    const cleaned = text
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    return schema.parse(JSON.parse(cleaned)) as T;
  } catch {
    return undefined;
  }
};
const score = (request: AssetRequest, asset: LibraryAsset) => {
  const wanted = new Set(tokens([request.description, ...request.tags].join(' ')));
  const primary = new Set(
    tokens([asset.name, ...asset.labels.vi, ...asset.labels.en].join(' ')).filter((t) =>
      wanted.has(t),
    ),
  ).size;
  const secondary = new Set(tokens(asset.description).filter((t) => wanted.has(t))).size;
  return primary * 2 + secondary;
};

/**
 * Models often miss the exact total by a few seconds or put a cue right at the scene end.
 * Normalize styles, cues, and modest duration drifts (≤50%) instead of throwing away a good draft.
 */
function normalizeDuration(result: ScriptResponse, target: number) {
  for (const scene of result.scenes) {
    if (!styles.includes(scene.textStyle)) scene.textStyle = styles[0]!;
  }
  const total = result.scenes.reduce((sum, scene) => sum + scene.seconds, 0);
  const min = 3,
    max = 15;
  if (
    total !== target &&
    total > 0 &&
    Math.abs(total - target) <= Math.max(12, target * 0.5) &&
    target >= result.scenes.length * min &&
    target <= result.scenes.length * max
  ) {
    for (const scene of result.scenes)
      scene.seconds = Math.max(min, Math.min(max, Math.round((scene.seconds * target) / total)));
    let diff = target - result.scenes.reduce((sum, scene) => sum + scene.seconds, 0);
    for (let guard = 0; diff !== 0 && guard < 1000; guard++) {
      const scene = result.scenes[guard % result.scenes.length]!;
      const step = diff > 0 ? 1 : -1;
      if (scene.seconds + step < min || scene.seconds + step > max) continue;
      scene.seconds += step;
      diff -= step;
    }
  }
  for (const scene of result.scenes)
    for (const cue of scene.cues)
      if (cue.at >= scene.seconds) cue.at = Math.max(0, scene.seconds - 0.5);
}

// The allowance covers the bounded library summary, instruction/schema text and the repair note.
const inputAllowance = (brief: ScriptBrief) => Buffer.byteLength(JSON.stringify(brief)) + 32_000;
/** Long videos are written in consecutive parts so each model call stays within output limits. */
const PART_SECONDS = 75;
export function scriptParts(seconds: number): number[] {
  if (seconds <= 90) return [seconds];
  const count = Math.ceil(seconds / PART_SECONDS);
  const base = Math.floor(seconds / count);
  return Array.from({ length: count }, (_, i) => (i < seconds % count ? base + 1 : base));
}
const partOutput = (parts: number) => (parts > 1 ? 16_000 : maxOutput);
export function scriptQuote(ai: Pick<AiService, 'quoteScript'>, input: unknown) {
  const brief = scriptBrief.parse(input);
  const parts = scriptParts(brief.seconds).length;
  return ai.quoteScript(
    3 * parts * inputAllowance(brief) + pickInput,
    3 * parts * partOutput(parts) + pickOutput,
  );
}

export async function generateScript(
  input: unknown,
  store: LibraryStore,
  ai: Pick<AiService, 'generateFor'>,
  signal?: AbortSignal,
) {
  const brief = scriptBrief.parse(input);
  const images = (brief.imageIds ?? []).map((id) => store.get(id));
  if (images.some((a) => a.review !== 'approved' || !['svg', 'image', 'map'].includes(a.kind)))
    throw new ProviderError('invalid');
  if (
    brief.attachments?.some(
      (a) => !existsSync(join(store.root, '..', 'cache', 'brief-images', a.id + '.png')),
    )
  )
    throw new ProviderError('invalid');
  const sourceData = brief.sources.map((s, i) => ({ ...s, id: `source-${i + 1}` }));
  const visualDensity = SCENE_COMPLEXITY_LAYERS[brief.complexity ?? 'standard'];
  const topicContext = `${brief.topic} ${brief.purpose}`;
  const geoBrief = GEO_HINT.test(topicContext);
  const libraryCatalog = buildLibraryCatalog(store, brief, geoBrief);
  const parts = scriptParts(brief.seconds);
  const outputTokens = partOutput(parts.length);
  const checkCancelled = () => {
    if (signal?.aborted) throw new ProviderError('cancelled');
  };
  async function ask(prompt: string, schema: z.ZodType, maxTokens: number) {
    checkCancelled();
    const bytes =
      Buffer.byteLength(prompt) + Buffer.byteLength(JSON.stringify(providerSchema(schema))) + 1000;
    if (bytes > (schema === pickResponse ? pickInput : inputAllowance(brief)))
      throw new ProviderError('invalid');
    return ai.generateFor(
      'script',
      { prompt, schema: providerSchema(schema), maxTokens, signal },
      bytes,
    );
  }

  let latest: ScriptResponse | undefined;
  let issues: string[][] = [];
  const written: ScriptResponse['scenes'] = [];
  for (const [partIndex, partSeconds] of parts.entries()) {
    const first = partIndex === 0;
    const last = partIndex === parts.length - 1;
    const part =
      parts.length > 1
        ? {
            index: partIndex + 1,
            total: parts.length,
            seconds: partSeconds,
            totalSeconds: brief.seconds,
            rule: first
              ? 'Write ONLY the opening part: start with a "hook" scene; do NOT use "closing".'
              : last
                ? 'Continue seamlessly from previousScenes and finish with a "closing" scene; do NOT use "hook".'
                : 'Continue seamlessly from previousScenes; use neither "hook" nor "closing".',
            previousScenes: written
              .slice(-6)
              .map((s) => ({ title: s.title, onScreen: s.onScreen })),
          }
        : undefined;
    const data = JSON.stringify({
      brief: { ...brief, seconds: partSeconds, sources: sourceData },
      ...(part ? { part } : {}),
      visualDensity,
      suppliedImages: images.map(({ id, name }) => ({ id, name: name.slice(0, 100) })),
      templates: SCENE_TEMPLATE_IDS,
      suggestedTemplates: DEFAULT_SCENE_SUGGESTIONS.find((pack) => pack.id === brief.field)
        ?.templates,
      effects: Object.keys(MOTIONS),
      textStyles: styles,
      librarySummary: store.summary(SCRIPT_SUMMARY_LIMIT),
      ...(libraryCatalog ? { libraryCatalog } : {}),
    });
    const basePrompt = `${SCRIPT_PROMPT_VERSION}\n${SCRIPT_PROMPT}\nSCRIPT_BRIEF_JSON\n${data}`;
    let partResult: ScriptResponse | undefined;
    let partIssues: string[][] = [];
    let correction = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      const result = read(
        draftResponse,
        (await ask(basePrompt + correction, strictDraftResponse, outputTokens)).text,
      );
      checkCancelled();
      if (result) normalizeDuration(result, partSeconds);
      const validStructure =
        result &&
        (!first || result.scenes[0]?.template === 'hook') &&
        (!last || result.scenes.at(-1)?.template === 'closing') &&
        result.scenes.reduce((seconds, scene) => seconds + scene.seconds, 0) === partSeconds &&
        result.scenes.every(
          (scene) =>
            styles.includes(scene.textStyle) && scene.cues.every((cue) => cue.at < scene.seconds),
        );
      if (!result || !validStructure) {
        correction =
          '\nRepair: return valid JSON, exact total duration, hook first, closing last, known text styles and cues within scenes.';
        continue;
      }
      partResult = result;
      partIssues = result.scenes.map((scene) => sourceIssues(scene, brief));
      if (!partIssues.some((list) => list.length)) break;
      correction =
        '\nRepair: remove unsupported numbers or quotations, or cite supplied evidence for them. Unsupported values: ' +
        JSON.stringify(partIssues.flat()).slice(0, 2500);
    }
    if (!partResult) throw new ProviderError('response');
    latest ??= { title: partResult.title, scenes: [] };
    written.push(...partResult.scenes);
    issues = issues.concat(partIssues);
  }
  if (!latest) throw new ProviderError('response');
  latest.scenes = written;
  let visualIndex = 0;
  const slots = new Map<string, LibraryAsset[]>();
  const dataDir = dirname(store.root);
  const hasSemantic = modelAvailable(dataDir);
  const selected = await Promise.all(
    latest.scenes.map(async (scene, i) =>
      Promise.all(
        scene.requests.map(async (request, j) => {
          if (request.kind === 'visual' && images.length)
            return images[visualIndex++ % images.length];
          let items = candidatesFor(store, request, topicContext);
          if (hasSemantic && items.length > 1) {
            const reranked = await semanticSearch(
              store,
              dataDir,
              {
                text: [request.description, ...request.tags].join(' '),
                review: 'approved',
                trash: false,
              },
              { items, more: false, total: items.length },
            ).catch(() => ({ items, more: false, total: items.length }));
            items = reranked.items;
          }
          const ranked = items
            .map((asset, order) => ({
              asset,
              score: score(request, asset),
              order,
            }))
            .sort((a, b) => b.score - a.score || a.order - b.order);
          const best = ranked[0];
          if (!best) return undefined;
          // If a background request has zero topical relevance, leave it unset so clean Vox paper shines!
          if (
            request.kind === 'visual' &&
            (request.role === 'background' || cleanCategory(request.category) === 'backgrounds') &&
            best.score === 0 &&
            !hasSemantic
          ) {
            return undefined;
          }
          const tied = ranked
            .filter((entry) => entry.score === best.score)
            .map((entry) => entry.asset);
          if (tied.length > 1) slots.set(`${i}:${j}`, tied);
          return best.asset;
        }),
      ),
    ),
  );

  // Guarantee no scene is ever left blank/text-only when approved library visuals exist:
  // search across the FULL approved library (not just top 12) and avoid repeating fallbacks.
  const bgCategoryIds = new Set(
    store
      .categories()
      .filter((c) => c.slug === 'backgrounds' || c.path.endsWith('/backgrounds'))
      .map((c) => c.id),
  );
  const allApprovedVisuals = approvedVisuals(store, geoBrief);
  const bgPool = allApprovedVisuals.filter((a) => isBackgroundAsset(a, bgCategoryIds));
  if (allApprovedVisuals.length) {
    const globalUsedIds = new Set(
      selected
        .flat()
        .filter(Boolean)
        .map((a) => a!.id),
    );
    let lastBgId: number | undefined;
    for (const [i, scene] of latest.scenes.entries()) {
      const row = selected[i]!;
      const usedIds = new Set(row.filter(Boolean).map((a) => a!.id));
      for (const [j, request] of scene.requests.entries()) {
        if (request.kind !== 'visual' || row[j]) continue;
        const queryText = `${request.description} ${request.tags.join(' ')} ${scene.title} ${scene.narration}`;
        if (request.role === 'background') {
          if (!bgPool.length) continue;
          const bgCandidates = bgPool.filter((a) => !usedIds.has(a.id) && a.id !== lastBgId);
          const effectiveBgPool = bgCandidates.length ? bgCandidates : bgPool;
          const pick = effectiveBgPool
            .map((asset, order) => ({
              asset,
              score:
                score({ ...request, description: queryText }, asset) -
                (globalUsedIds.has(asset.id) ? 1.2 : 0),
              order,
            }))
            .sort((a, b) => b.score - a.score || a.order - b.order)[0]?.asset;
          if (pick) {
            row[j] = pick;
            usedIds.add(pick.id);
            globalUsedIds.add(pick.id);
            lastBgId = pick.id;
          }
          continue;
        }
        const hasAnyMatchedFgInScene = scene.requests.some(
          (r, idx) => r.kind === 'visual' && r.role !== 'background' && Boolean(row[idx]),
        );
        // Intelligent Asset Restraint: do NOT stuff random zero-relevance fallbacks into optional
        // decorative slots when the scene already has a valid visual subject!
        const foregroundPool = allApprovedVisuals.filter(
          (a) => !usedIds.has(a.id) && !isBackgroundAsset(a, bgCategoryIds),
        );
        let pool = foregroundPool.length
          ? foregroundPool
          : allApprovedVisuals.filter((a) => !usedIds.has(a.id));
        if (hasSemantic && pool.length > 1) {
          const reranked = await semanticSearch(
            store,
            dataDir,
            { text: queryText, review: 'approved', trash: false },
            { items: pool, more: false, total: pool.length },
          ).catch(() => ({ items: pool, more: false, total: pool.length }));
          pool = reranked.items;
        }
        const bestCandidate = pool
          .map((asset, order) => {
            const rawScore = score({ ...request, description: queryText }, asset);
            return {
              asset,
              rawScore,
              score: rawScore - (globalUsedIds.has(asset.id) ? 1.5 : 0),
              order,
            };
          })
          .sort((a, b) => b.score - a.score || a.order - b.order)[0];
        if (
          bestCandidate &&
          (bestCandidate.rawScore > 0 ||
            hasSemantic ||
            request.essential === true ||
            !hasAnyMatchedFgInScene)
        ) {
          row[j] = bestCandidate.asset;
          usedIds.add(bestCandidate.asset.id);
          globalUsedIds.add(bestCandidate.asset.id);
        }
      }

      // Ensure every scene gets a calm editorial background when approved backgrounds exist.
      const hasMatchedBg = scene.requests.some(
        (req, idx) =>
          req.kind === 'visual' &&
          (req.role === 'background' ||
            (row[idx] && isBackgroundAsset(row[idx]!, bgCategoryIds))) &&
          Boolean(row[idx]),
      );
      if (!hasMatchedBg && bgPool.length) {
        const queryText = `${scene.title} ${scene.narration} paper editorial background`;
        const bgCandidates = bgPool.filter((a) => !usedIds.has(a.id) && a.id !== lastBgId);
        const effectiveBgPool = bgCandidates.length ? bgCandidates : bgPool;
        const pick = effectiveBgPool
          .map((asset, order) => ({
            asset,
            score:
              score(
                {
                  kind: 'visual',
                  category: 'backgrounds',
                  description: queryText,
                  tags: ['background', 'paper'],
                },
                asset,
              ) - (globalUsedIds.has(asset.id) ? 1.2 : 0),
            order,
          }))
          .sort((a, b) => b.score - a.score || a.order - b.order)[0]?.asset;
        if (pick) {
          scene.requests.push({
            kind: 'visual',
            category: 'backgrounds',
            description: pick.name,
            tags: ['background', 'editorial'],
            role: 'background',
            size: 'full',
            zone: 'center',
            trigger: '',
          });
          row.push(pick);
          usedIds.add(pick.id);
          globalUsedIds.add(pick.id);
          lastBgId = pick.id;
        }
      }
    }
  }

  // Enrich scenes with crisp Vox SFX (paper/whoosh/pop) and background music when available in library.
  const allApprovedSfx = [...store.assets('sfx')].filter((a) => a.review === 'approved');
  if (allApprovedSfx.length) {
    const voxSfxPool = allApprovedSfx.filter((a) =>
      /\b(paper|whoosh|pop|click|ding)\b/i.test(`${a.path} ${a.name}`),
    );
    const sfxPool = voxSfxPool.length ? voxSfxPool : allApprovedSfx;
    let sfxCursor = 0;
    for (const [i, scene] of latest.scenes.entries()) {
      const row = selected[i]!;
      const hasSfx = scene.requests.some((req, idx) => req.kind === 'sfx' && Boolean(row[idx]));
      // Match any unmatched SFX request first.
      for (const [j, req] of scene.requests.entries()) {
        if (req.kind !== 'sfx' || row[j]) continue;
        const pick =
          sfxPool
            .map((asset, order) => ({ asset, score: score(req, asset), order }))
            .sort((a, b) => b.score - a.score || a.order - b.order)[0]?.asset ??
          sfxPool[sfxCursor++ % sfxPool.length];
        if (pick) row[j] = pick;
      }
      // Guarantee crisp Vox paper/whoosh/pop SFX on opening & scene transitions when none exist.
      const nowHasSfx = scene.requests.some((req, idx) => req.kind === 'sfx' && Boolean(row[idx]));
      if (!hasSfx && !nowHasSfx && (i === 0 || i % 2 === 1 || scene.template === 'closing')) {
        const pick = sfxPool[sfxCursor++ % sfxPool.length]!;
        scene.requests.push({
          kind: 'sfx',
          category: 'sfx',
          description: pick.name,
          tags: ['sfx', 'paper', 'transition'],
          role: 'background',
          trigger: '',
        });
        row.push(pick);
      }
    }
  }
  const allApprovedMusic = [...store.assets('music')].filter((a) => a.review === 'approved');
  const hasAnyMusic = latest.scenes.some((scene, i) =>
    scene.requests.some((req, j) => req.kind === 'music' && Boolean(selected[i]?.[j])),
  );
  if (allApprovedMusic.length && !hasAnyMusic && latest.scenes[0]) {
    const pick =
      allApprovedMusic.find((a) => /calm|neutral|inspiring/i.test(`${a.path} ${a.name}`)) ??
      allApprovedMusic[0]!;
    latest.scenes[0].requests.push({
      kind: 'music',
      category: '',
      description: pick.name,
      tags: ['music', 'editorial'],
      role: 'background',
      trigger: '',
    });
    selected[0]!.push(pick);
  }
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
  // Visual Director Pass: Analyze -> Plan -> Intelligent Asset Selection & Warnings per scene
  const targetFormat = brief.format ?? '9:16';
  const targetComplexity = brief.complexity ?? 'standard';
  let prevPlan: SceneDirectorPlan | undefined;
  const curatedAssets: LibraryAsset[] = [];

  const scenes = latest.scenes.map((scene, i) => {
    const rawRow = selected[i] ?? [];
    const assetById = new Map(
      rawRow.filter((a): a is LibraryAsset => Boolean(a)).map((a) => [a.id, a]),
    );
    const curation = curateSceneAssets({
      sceneIndex: i,
      narration: scene.narration,
      claimsCount: scene.claims.length,
      complexity: targetComplexity,
      format: targetFormat,
      geoTopic: geoBrief,
      requests: scene.requests,
      matches: rawRow.map((asset, idx) =>
        asset
          ? {
              id: asset.id,
              name: asset.name.slice(0, 300),
              score: score(scene.requests[idx]!, asset),
              isMap: isMapAsset(asset),
              isBg: isBackgroundAsset(asset, bgCategoryIds),
            }
          : null,
      ),
      language: brief.language,
    });
    for (const m of curation.matches) {
      if (m) {
        const full = assetById.get(m.id);
        if (full) curatedAssets.push(full);
      }
    }

    const directed = planSceneDirection({
      index: i,
      totalScenes: latest!.scenes.length,
      title: scene.title,
      narration: scene.narration,
      onScreen: scene.onScreen,
      template: scene.template,
      claimsCount: scene.claims.length,
      requests: curation.requests,
      format: targetFormat,
      existingPlan: scene.director,
      prevPlan,
    });
    prevPlan = directed.plan;

    const directorReport: SceneDirectorReport = mergeDirectorReports(undefined, {
      warnings: curation.warnings,
      prunedAssets: curation.prunedAssets,
      autoFixes: [...curation.autoFixes, ...directed.notes],
      qualityScore: Math.max(
        60,
        100 -
          curation.warnings.reduce(
            (pen, w) =>
              pen +
              (w.level === 'CRITICAL'
                ? 25
                : w.level === 'HIGH'
                  ? 14
                  : w.level === 'MEDIUM'
                    ? 7
                    : 3),
            0,
          ),
      ),
    });

    return {
      ...scene,
      onScreen: directed.effectiveOnScreen,
      requests: curation.requests,
      director: directed.plan,
      directorReport,
      issues: issues[i] ?? [],
      matches: curation.matches,
    };
  });
  return {
    brief,
    title: latest.title,
    scenes,
    assets: [...images, ...curatedAssets],
  };
}

export function saveScriptDraft(
  dataDir: string,
  store: LibraryStore,
  result: Awaited<ReturnType<typeof generateScript>>,
  mock: boolean,
) {
  const id = randomUUID();
  const now = new Date().toISOString();
  const folder = join(
    dataDir,
    mock ? 'demo-projects' : 'projects',
    `${now.slice(0, 10)}_script-${id}`,
  );
  const unique = new Map(result.assets.map((asset) => [asset.id, asset]));
  const { sources, ...brief } = result.brief;
  const project = ProjectSchema.parse({
    schemaVersion: PROJECT_SCHEMA_VERSION,
    meta: {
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
    settings: { format: brief.format ?? '9:16' },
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
      libraryAssetId: asset.id,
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
    writeFileSync(join(staging, 'project.json'), JSON.stringify(project, null, 2), { flag: 'wx' });
    writeFileSync(
      join(staging, 'run-log.jsonl'),
      JSON.stringify({
        time: now,
        event: 'script draft generated',
        mock,
        promptVersion: SCRIPT_PROMPT_VERSION,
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
