import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { PNG } from 'pngjs';
import { z } from 'zod';
import {
  SCENE_COMPLEXITY_LAYERS,
  type AssetRequest,
  type AssetRole,
  type AssetZone,
  type SceneDirectorPlan,
} from '../core/project/scriptDraft';
import {
  buildSceneDirectorEffects,
  computeCanvasSafeBounds,
  filterActiveAssetWarnings,
  mergeDirectorReports,
  planSceneDirection,
  resolveAdaptiveZoneCoords,
  resolveHierarchyBounds,
  resolveLayerMotionEffects,
  sanitizeAndCompileKeyframes,
  validateAndAutoFixScene,
  type StagedVisualEntry,
} from '../core/project/visualDirector';
import { TEXT_STYLES } from '../core/textStyles';
import { cueFrame, originalWordTimes, type WordTime } from '../core/speech/voiceTiming';
import type { NormalizedSpeech } from '../core/speech/normalize';
import {
  ClipSchema,
  TrackSchema,
  type Asset,
  type Clip,
  type Project,
  type Track,
} from '../core/project/schema';
import type { VoiceChoice, VoiceProgress } from '../core/project/scriptEditor';
import { ProviderError, type Speech } from '../providers';
import type { AiService } from './ai-service';
import { audioDuration, audioPreview } from '../audio/decode';
import { alignRecording } from './voiceAlignment';
import { VIENEU_PROVIDER_ID } from '../core/speech/vieneu';
import { estimateProportionalWords, synthesizeVieNeu } from './vieneuTts';

export type VoiceRuntime = {
  binaries?: string | null;
  progress?: (value: VoiceProgress) => void;
  align?: (
    input: string,
    language: string,
    seconds: number,
    progress: (n: number) => void,
  ) => Promise<WordTime[]>;
  synthesizeVieNeu?: (input: { text: string; voice: string; language?: string }) => Promise<Speech>;
};
export const voiceHash = (text: string, voice: VoiceChoice) =>
  createHash('sha256')
    .update(JSON.stringify([text, voice.provider, voice.model, voice.voice, voice.language]))
    .digest('hex');
const timed = z.object({
  text: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
});
const cachedSpeech = z.object({
  format: z.enum(['wav', 'mp3']),
  audio: z.string().min(1).max(45_000_000),
  words: z.array(timed).max(4000).optional(),
  aligned: z.boolean().optional(),
});
const cacheFile = (dir: string, hash: string) => join(dir, 'cache', 'voice', hash + '.json');
export function cachedVoice(dir: string, hash: string) {
  try {
    return cachedSpeech.parse(JSON.parse(readFileSync(cacheFile(dir, hash), 'utf8')));
  } catch {
    return undefined;
  }
}
function persistCache(dir: string, hash: string, data: z.infer<typeof cachedSpeech>) {
  const path = cacheFile(dir, hash);
  mkdirSync(dirname(path), { recursive: true });
  const temp = path + '.' + randomUUID();
  try {
    writeFileSync(temp, JSON.stringify(data), { flag: 'wx' });
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}
const inFlight = new Map<string, Promise<z.infer<typeof cachedSpeech>>>();
async function synthesized(
  dir: string,
  hash: string,
  voice: VoiceChoice,
  text: string,
  ai: Pick<AiService, 'synthesize'>,
  runtime?: VoiceRuntime,
) {
  const existing = cachedVoice(dir, hash);
  if (existing) return existing;
  const path = cacheFile(dir, hash);
  const current = inFlight.get(path);
  if (current) return current;
  const pending = (async () => {
    let speech: Speech;
    if (voice.provider === VIENEU_PROVIDER_ID) {
      speech = await (runtime?.synthesizeVieNeu
        ? runtime.synthesizeVieNeu({ text, voice: voice.voice, language: voice.language })
        : synthesizeVieNeu(dir, { text, voice: voice.voice, language: voice.language }));
    } else {
      try {
        speech = await ai.synthesize(voice.provider, { ...voice, text });
      } catch (error) {
        if (!(error instanceof ProviderError) || error.code !== 'network') throw error;
        await delay(350);
        speech = await ai.synthesize(voice.provider, { ...voice, text });
      }
    }
    const data = cachedSpeech.parse({
      format: speech.format,
      audio: speech.audio.toString('base64'),
      words: speech.words,
    });
    persistCache(dir, hash, data);
    return data;
  })();
  inFlight.set(path, pending);
  try {
    return await pending;
  } finally {
    inFlight.delete(path);
  }
}

export async function sceneAudio(options: {
  dataDir: string;
  folder: string;
  id: string;
  voice: VoiceChoice;
  text: NormalizedSpeech;
  runtime: VoiceRuntime;
  ai: Pick<AiService, 'synthesize'>;
  recording?: string;
  legacy?: { file: string; words?: WordTime[] };
}) {
  const { dataDir, folder, id, voice, text, runtime, ai, recording, legacy } = options;
  const progress = (phase: VoiceProgress['phase'], fraction?: number) =>
    runtime.progress?.({ sceneId: id, phase, fraction });
  const binaries = runtime.binaries ?? null;
  const hash = voiceHash(text.spoken, voice);
  progress('synthesis');
  let cached: z.infer<typeof cachedSpeech>;
  if (recording) {
    const seconds = await audioDuration(recording, binaries);
    if (seconds > 300) throw new ProviderError('invalid');
    const wave = await audioPreview(recording, binaries, seconds + 1, 24000);
    cached = { format: 'wav', audio: wave.toString('base64') };
  } else if (legacy) {
    const format = legacy.file.endsWith('.wav') ? 'wav' : 'mp3';
    cached = { format, audio: readFileSync(legacy.file).toString('base64'), words: legacy.words };
  } else cached = await synthesized(dataDir, hash, voice, text.spoken, ai, runtime);

  const fileHash = recording ? createHash('sha256').update(cached.audio).digest('hex') : hash;
  const file = `assets/voice-${fileHash}.${cached.format}`;
  const destination = join(folder, file);
  const temporary = join(dirname(destination), `.voice-${randomUUID()}.${cached.format}`);
  try {
    writeFileSync(temporary, Buffer.from(cached.audio, 'base64'), { flag: 'wx' });
    const seconds = await audioDuration(temporary, binaries);
    const durationMs = Math.max(1, Math.round(seconds * 1000));
    let wroteAlignment = false;
    let words = originalWordTimes(text, cached.words ?? [], durationMs);
    const expected = text.original.match(/[^\s]*[\p{L}\p{N}][^\s]*/gu)?.length ?? 0;
    if (words.length < Math.max(1, Math.ceil(expected * (cached.aligned ? 0.5 : 0.8)))) {
      const onDownload = (fraction: number) =>
        progress(fraction < 1 ? 'download' : 'alignment', fraction);
      progress('alignment');
      let observed: WordTime[];
      try {
        observed = await (runtime.align
          ? runtime.align(temporary, voice.language, seconds, onDownload)
          : alignRecording(
              dataDir,
              temporary,
              text.spoken,
              voice.language,
              seconds,
              binaries,
              onDownload,
            ));
      } catch (error) {
        if (voice.provider === VIENEU_PROVIDER_ID && !runtime.align) {
          observed = estimateProportionalWords(text.spoken, durationMs);
        } else {
          throw error;
        }
      }
      words = originalWordTimes(text, observed, durationMs);
      if (words.length < Math.max(1, Math.ceil(expected / 2))) {
        if (voice.provider === VIENEU_PROVIDER_ID && !runtime.align) {
          observed = estimateProportionalWords(text.spoken, durationMs);
          words = originalWordTimes(text, observed, durationMs);
        } else {
          throw new ProviderError('alignmentFailed');
        }
      }
      cached.words = observed;
      cached.aligned = true;
      wroteAlignment = true;
    }
    if (!recording && (legacy || wroteAlignment)) persistCache(dataDir, hash, cached);
    renameSync(temporary, destination);
    return {
      sceneId: id,
      signature: hash,
      file,
      durationMs,
      normalization: text,
      words,
      recorded: Boolean(recording),
    };
  } finally {
    rmSync(temporary, { force: true });
  }
}

export async function runVoiceQueue<T>(items: T[], work: (item: T) => Promise<void>) {
  let index = 0;
  let failure: unknown;
  async function worker() {
    while (!failure && index < items.length) {
      const item = items[index++]!;
      try {
        await work(item);
      } catch (error) {
        failure ??= error;
      }
    }
  }
  await Promise.all([worker(), worker()]);
  if (failure) throw failure;
}

const prefix = 'voice-pipeline-';
type VisualRole = AssetRole;
interface VisualMetrics {
  transparent: boolean;
  aspect: number;
}

function inspectVisualMetrics(projectDir: string | undefined, asset: Asset): VisualMetrics {
  if (!projectDir) return { transparent: Boolean(asset.paperMask), aspect: 1 };
  const full = join(projectDir, asset.file);
  if (!existsSync(full)) return { transparent: Boolean(asset.paperMask), aspect: 1 };
  const lower = asset.file.toLowerCase();
  if (lower.endsWith('.svg')) {
    try {
      const svg = readFileSync(full, 'utf8');
      const vb = svg.match(
        /viewBox\s*=\s*["']\s*[-+]?[\d.]+\s+[-+]?[\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i,
      );
      let aspect = 1;
      if (vb) {
        const w = Number(vb[1]);
        const h = Number(vb[2]);
        if (w > 0 && h > 0) aspect = w / h;
      } else {
        const wm = svg.match(/\bwidth\s*=\s*["']([\d.]+)/i);
        const hm = svg.match(/\bheight\s*=\s*["']([\d.]+)/i);
        const w = Number(wm?.[1] ?? 0);
        const h = Number(hm?.[1] ?? 0);
        if (w > 0 && h > 0) aspect = w / h;
      }
      return { transparent: true, aspect: Math.min(2.6, Math.max(0.4, aspect)) };
    } catch {
      return { transparent: true, aspect: 1 };
    }
  }
  if (lower.endsWith('.png')) {
    try {
      const png = PNG.sync.read(readFileSync(full));
      const pixels = png.width * png.height;
      const aspect =
        png.width > 0 && png.height > 0 ? Math.min(2.6, Math.max(0.4, png.width / png.height)) : 1;
      if (asset.paperMask) return { transparent: true, aspect };
      if (!pixels) return { transparent: false, aspect };
      const step = Math.max(1, Math.floor(pixels / 4096));
      let sampled = 0,
        transparent = 0;
      for (let i = 0; i < pixels; i += step) {
        sampled++;
        if ((png.data[i * 4 + 3] ?? 255) < 128) transparent++;
      }
      return { transparent: transparent / Math.max(1, sampled) >= 0.08, aspect };
    } catch {
      return { transparent: Boolean(asset.paperMask), aspect: 1 };
    }
  }
  return { transparent: Boolean(asset.paperMask), aspect: 1.4 };
}

function classifyVisualRole(
  request: AssetRequest | undefined,
  asset: Asset,
  transparent: boolean,
): VisualRole {
  if (request?.role) return request.role;
  const cat = (request?.category ?? '').replace(/^[\s[\]()]+|[\s[\]()]+$/g, '').toLowerCase();
  const text =
    `${cat} ${request?.description ?? ''} ${(request?.tags ?? []).join(' ')} ${asset.name}`.toLowerCase();
  if (
    cat === 'backgrounds' ||
    /\b(background|backdrop|wallpaper|canvas|sky|nền)\b/i.test(text) ||
    (asset.type === 'image' && !transparent && !asset.paperMask)
  )
    return 'background';
  if (
    cat === 'symbols' ||
    /\b(arrow|mũi tên|circle|vòng|pin|ghim|star|huy hiệu|badge|question|dấu hỏi|highlight|vệt|chevron|check|tích)\b/i.test(
      text,
    )
  )
    return 'accent';
  if (
    [
      'maps',
      'countries',
      'vietnam',
      'vietnam-provinces',
      'vietnam-locators',
      'world',
      'buildings',
      'nature',
    ].includes(cat)
  )
    return 'midground';
  return 'hero';
}

function fallbackZonesFor(format: Project['settings']['format']): AssetZone[] {
  return format === '9:16'
    ? ['center', 'top', 'bottom', 'upper-left', 'lower-right', 'upper-right', 'lower-left']
    : ['center', 'left', 'right', 'upper-right', 'lower-left', 'upper-left', 'lower-right'];
}

/**
 * Runs the full Visual Director compose + 5-timestamp preview review + auto-fix + re-validation
 * pass to update `scene.draft.director` and `scene.draft.directorReport` even before voice audio exists.
 */
export function refreshDirectorReports(project: Project, projectDir?: string) {
  const hasPipelineTracks = project.timeline.tracks.some((t) => t.id.startsWith(prefix));
  if (hasPipelineTracks) {
    syncVoiceTimeline(project, projectDir);
    return;
  }
  const savedTimeline = structuredClone(project.timeline);
  const savedAssets = structuredClone(project.assets);
  syncVoiceTimeline(project, projectDir);
  project.timeline = savedTimeline;
  project.assets = savedAssets;
}

export function syncVoiceTimeline(project: Project, projectDir?: string) {
  const { timeline, script } = project;
  const { fps } = timeline;
  const prevSceneBackdrop = new Map<
    string,
    { bgAssetRef?: string; bgOpacity?: number; paper?: string }
  >();
  for (const tr of timeline.tracks) {
    if (tr.id !== prefix + 'scenes') continue;
    for (const c of tr.clips) {
      const bgAssetRef =
        typeof c.props.bgAssetRef === 'string' && c.props.bgAssetRef
          ? c.props.bgAssetRef
          : undefined;
      const bgOpacity =
        typeof c.props.bgOpacity === 'number' && Number.isFinite(c.props.bgOpacity)
          ? c.props.bgOpacity
          : undefined;
      const paper = typeof c.props.paper === 'string' ? c.props.paper : undefined;
      if (bgAssetRef || paper) prevSceneBackdrop.set(c.id, { bgAssetRef, bgOpacity, paper });
    }
  }
  const retained = timeline.tracks.filter((track) => !track.id.startsWith(prefix));
  const scenes = TrackSchema.parse({ id: prefix + 'scenes', kind: 'scenes', clips: [] });
  const bgTrack = TrackSchema.parse({
    id: prefix + 'visual-bg',
    kind: 'visual',
    depth: 0,
    clips: [],
  });
  const midTrack = TrackSchema.parse({
    id: prefix + 'visual-mid',
    kind: 'visual',
    depth: 1,
    clips: [],
  });
  const heroTrack = TrackSchema.parse({
    id: prefix + 'visual-hero',
    kind: 'visual',
    depth: 2,
    clips: [],
  });
  const accentTrack = TrackSchema.parse({
    id: prefix + 'visual-accent',
    kind: 'visual',
    depth: 3,
    clips: [],
  });
  const textTrack = TrackSchema.parse({ id: prefix + 'text', kind: 'text', depth: 4, clips: [] });
  const voice = TrackSchema.parse({ id: prefix + 'voice', kind: 'voice', clips: [] });
  const subtitles = TrackSchema.parse({ id: prefix + 'subtitles', kind: 'subtitles', clips: [] });
  const musicTrack = TrackSchema.parse({ id: prefix + 'music', kind: 'music', clips: [] });
  const sfxTrack = TrackSchema.parse({ id: prefix + 'sfx', kind: 'sfx', clips: [] });
  const ambienceTrack = TrackSchema.parse({ id: prefix + 'ambience', kind: 'ambience', clips: [] });

  const oldAudio = new Set(
    project.assets.filter((asset) => asset.id.startsWith(prefix)).map((asset) => asset.id),
  );
  project.assets = project.assets.filter(
    (asset) =>
      !oldAudio.has(asset.id) ||
      retained.some((track) => track.clips.some((clip) => clip.assetRef === asset.id)),
  );

  const density = SCENE_COMPLEXITY_LAYERS[script.brief?.complexity ?? 'standard'];
  const maxVisualLayers = Math.max(12, density.maxLayers);
  const metricsCache = new Map<string, VisualMetrics>();
  const metricsOf = (asset: Asset) => {
    let cached = metricsCache.get(asset.id);
    if (!cached) {
      cached = inspectVisualMetrics(projectDir, asset);
      metricsCache.set(asset.id, cached);
    }
    return cached;
  };

  let start = 0;
  let primaryMusic: Asset | undefined;
  let primaryAmbience: Asset | undefined;
  let prevDirectorPlan: SceneDirectorPlan | undefined;
  const subtitlesActive = !retained.some((track) => track.kind === 'subtitles' && !track.muted);

  for (const [index, scene] of script.scenes.entries()) {
    const recording = script.voices?.find(
      (row) =>
        row.sceneId === scene.id &&
        row.durationMs &&
        (!row.normalization || row.normalization.original === scene.narration),
    );
    const duration = Math.max(
      1,
      Math.ceil(
        recording?.durationMs
          ? (recording.durationMs * fps) / 1000
          : (scene.draft?.seconds ?? 5) * fps,
      ),
    );
    const id = prefix + index;
    const draft = scene.draft;
    const words = recording?.words ?? [];
    const aligned = (draft?.cues ?? []).map((cue) => ({
      ...cue,
      frame: cueFrame(words, cue.keyword ?? cue.label, fps),
    }));
    const cues = aligned.filter((cue) => cue.frame !== undefined && cue.frame < duration);
    const effects = (draft?.effects ?? []).flatMap((name, i) => {
      const cue =
        aligned.find((candidate) => candidate.effect === name) ??
        (aligned[i]?.effect === undefined ? aligned[i] : undefined);
      if (cue && !cues.includes(cue)) return [];
      return [{ name, params: {}, startFrame: cue?.frame }];
    });

    const matchedVisuals: { asset: Asset; request?: AssetRequest }[] = [];
    const seenVisual = new Set<string>();
    const supplied = script.brief?.attachments;
    if (supplied?.length) {
      const attached = project.assets.find(
        (a) => a.id === 'input-' + supplied[index % supplied.length]!.id,
      );
      if (attached && !seenVisual.has(attached.id)) {
        seenVisual.add(attached.id);
        matchedVisuals.push({ asset: attached });
      }
    }
    for (const [i, match] of (draft?.matches ?? []).entries()) {
      if (!match) continue;
      const req = draft?.requests[i];
      const asset = project.assets.find((a) => a.id === 'library-' + match.id);
      if (!asset) continue;
      if (req?.kind === 'visual') {
        if (!seenVisual.has(asset.id) && matchedVisuals.length < maxVisualLayers) {
          seenVisual.add(asset.id);
          matchedVisuals.push({ asset, request: req });
        }
      } else if (req?.kind === 'music' && asset.type === 'audio' && !primaryMusic) {
        primaryMusic = asset;
      } else if (req?.kind === 'ambience' && asset.type === 'audio' && !primaryAmbience) {
        primaryAmbience = asset;
      } else if (req?.kind === 'sfx' && asset.type === 'audio') {
        const at = start + Math.min(cues[0]?.frame ?? 0, Math.max(0, duration - 10));
        sfxTrack.clips.push(
          ClipSchema.parse({
            id: `${id}-sfx-${i}`,
            track: 'sfx',
            start: at,
            duration: Math.min(Math.max(10, duration - (at - start)), Math.round(fps * 1.8)),
            assetRef: asset.id,
            props: { volume: 0.55, loop: false, fadeIn: 0.01, fadeOut: 0.05 },
          }),
        );
      }
    }

    const multiLayer = matchedVisuals.length >= 1;
    const primaryVisual = matchedVisuals[0]?.asset;

    if (multiLayer) {
      const grouped: Record<
        VisualRole,
        { asset: Asset; request?: AssetRequest; transparent: boolean; aspect: number }[]
      > = {
        background: [],
        midground: [],
        hero: [],
        accent: [],
      };
      const roleNotes: string[] = [];
      for (const item of matchedVisuals) {
        const metrics = metricsOf(item.asset);
        let role = classifyVisualRole(item.request, item.asset, metrics.transparent);
        // Never stretch a tall narrow transparent cutout into a full-bleed background.
        if (role === 'background' && metrics.transparent && metrics.aspect < 0.85) {
          role = 'hero';
          roleNotes.push(
            project.meta.language === 'vi'
              ? `Chuyển hình cắt đứng "${item.asset.name}" từ nền sang chủ thể để không bị kéo giãn.`
              : `Reclassified portrait cutout "${item.asset.name}" from background to hero.`,
          );
        }
        if (role === 'background' && grouped.background.length >= 1)
          grouped.midground.push({ ...item, ...metrics });
        else grouped[role].push({ ...item, ...metrics });
      }

      // STAGE 1: Visual Director Scene Plan (Intent, Aesthetic, Adaptive Composition, Selective Title, Motion & Camera)
      const rawOnScreen = draft ? draft.onScreen : scene.title;
      const directed = planSceneDirection({
        index,
        totalScenes: script.scenes.length,
        title: scene.title,
        narration: scene.narration,
        onScreen: rawOnScreen,
        template: draft?.template,
        claimsCount: draft?.claims.length ?? 0,
        requests: draft?.requests ?? [],
        format: project.settings.format,
        existingPlan: draft?.director,
        prevPlan: prevDirectorPlan,
      });
      const plan = directed.plan;
      prevDirectorPlan = plan;
      if (draft) {
        draft.director = plan;
      }

      const roleTracks: Record<VisualRole, Track> = {
        background: bgTrack,
        midground: midTrack,
        hero: heroTrack,
        accent: accentTrack,
      };
      const foregroundCount =
        grouped.midground.length + grouped.hero.length + grouped.accent.length;
      const maxVisibleOffset = Math.max(
        0,
        duration - Math.min(duration - 1, Math.round(fps * 1.1)),
      );
      const firstBeatCap =
        grouped.background.length === 0
          ? Math.min(Math.round(fps * 0.3), Math.floor(duration * 0.12))
          : Math.min(Math.round(fps * 0.5), Math.floor(duration * 0.2));

      //STAGE 2: Safe-Area & Title-Aware Canvas Geometry
      const headline = plan.titleMode === 'none' ? '' : directed.effectiveOnScreen.trim();
      const safeBounds = computeCanvasSafeBounds(
        project.settings.format,
        subtitlesActive && Boolean(words.length || !script.voices?.length),
        headline ? plan.titleMode : 'none',
        plan.titleZone,
      );

      // Pre-compute spoken-beat entrance offsets for foreground layers
      const plannedOffsets = new Map<string, number>();
      const fgPlan: { key: string; role: VisualRole; offset: number; order: number }[] = [];
      let planOrder = 0;
      for (const role of ['midground', 'hero', 'accent'] as const) {
        for (const [slotIdx, entry] of grouped[role].entries()) {
          const triggerOffset = entry.request?.trigger?.trim()
            ? cueFrame(words, entry.request.trigger, fps)
            : undefined;
          const cueOffset = entry.request?.trigger?.trim() ? cues[planOrder]?.frame : undefined;
          const autoOffset =
            planOrder === 0
              ? 0
              : Math.min(
                  Math.round(fps * 0.9),
                  Math.round(duration * 0.35),
                  planOrder * Math.round(fps * 0.28),
                );
          const rawOffset = triggerOffset ?? cueOffset ?? autoOffset;
          const clampedOffset = Math.min(maxVisibleOffset, Math.max(0, rawOffset));
          fgPlan.push({
            key: `${role}:${slotIdx}`,
            role,
            offset: clampedOffset,
            order: planOrder,
          });
          planOrder++;
        }
      }
      if (fgPlan.length) {
        const mainSubjects = fgPlan
          .filter((p) => p.role === 'hero' || p.role === 'midground')
          .sort((a, b) => a.offset - b.offset || a.order - b.order);
        if (mainSubjects.length) {
          if (grouped.background.length === 0 && mainSubjects[0]!.offset > firstBeatCap) {
            mainSubjects[0]!.offset = firstBeatCap;
          }
          const accentFloor = Math.min(
            maxVisibleOffset,
            mainSubjects[0]!.offset + Math.round(fps * 0.35),
          );
          for (const item of fgPlan) {
            if (item.role === 'accent' && item.offset < accentFloor) {
              item.offset = accentFloor;
            }
          }
        } else if (grouped.background.length === 0) {
          const earliest = [...fgPlan].sort((a, b) => a.offset - b.offset || a.order - b.order)[0]!;
          if (earliest.offset > firstBeatCap) earliest.offset = firstBeatCap;
        }
        const sortedPlan = [...fgPlan].sort((a, b) => a.offset - b.offset || a.order - b.order);
        const minStagger = Math.round(fps * 0.25);
        for (let k = 1; k < sortedPlan.length; k++) {
          const prev = sortedPlan[k - 1]!;
          const cur = sortedPlan[k]!;
          if (
            cur.offset < prev.offset + minStagger &&
            prev.offset + minStagger <= maxVisibleOffset
          ) {
            cur.offset = prev.offset + minStagger;
          }
        }
        for (const p of sortedPlan) plannedOffsets.set(p.key, p.offset);
      }

      const preservedBg = prevSceneBackdrop.get(id + '-scene');
      const hasPreservedBgAsset =
        Boolean(preservedBg?.bgAssetRef) &&
        project.assets.some((a) => a.id === preservedBg?.bgAssetRef);

      const occupied: {
        x: number;
        y: number;
        offset: number;
        role: VisualRole;
        intentionalOverlap: boolean;
      }[] = [];
      const altZones = fallbackZonesFor(project.settings.format);
      const stagedEntries: StagedVisualEntry[] = [];
      const keyframeNotes: string[] = [];
      let layerOrder = 0;
      let anyChoreographedObject = false;

      // First pass: check if any foreground layer has valid non-static keyframes so Motion Budget can coordinate
      const cameraWantsMove = plan.camera !== 'locked' && plan.camera !== 'parallax-depth';

      for (const role of ['background', 'midground', 'hero', 'accent'] as const) {
        if (role === 'background' && hasPreservedBgAsset) continue;
        const list = grouped[role];
        const created: {
          clip: Clip;
          offset: number;
          trigger?: string;
          entry: (typeof list)[number];
          isPrimaryFocal: boolean;
        }[] = [];

        for (const [slotIdx, entry] of list.entries()) {
          const offset =
            role === 'background' ? 0 : (plannedOffsets.get(`${role}:${slotIdx}`) ?? 0);
          const isPrimaryFocal =
            (role === 'hero' && slotIdx === 0) ||
            (role === 'midground' && grouped.hero.length === 0 && slotIdx === 0);
          const intentionalOverlap =
            Boolean(entry.request?.intentionalOverlap) || role === 'accent';

          let pos = resolveAdaptiveZoneCoords(
            entry.request?.zone,
            role,
            slotIdx,
            list.length,
            foregroundCount,
            project.settings.format,
            plan.composition,
            safeBounds,
          );

          // Spread simultaneous unintended overlapping foreground clips into clean adaptive zones
          if (role !== 'background' && !intentionalOverlap) {
            const minSep = project.settings.format === '9:16' ? 0.17 : 0.16;
            const overlapsNow = (cand: { x: number; y: number }) =>
              occupied.some((o) => {
                if (o.intentionalOverlap) return false;
                const closeInSpace = Math.hypot(o.x - cand.x, o.y - cand.y) < minSep;
                if (!closeInSpace) return false;
                if (
                  role === 'hero' &&
                  o.role === 'hero' &&
                  Math.abs(offset - o.offset) >= Math.round(fps * 0.9)
                ) {
                  return false;
                }
                return true;
              });
            if (overlapsNow(pos)) {
              for (const z of altZones) {
                const candidate = resolveAdaptiveZoneCoords(
                  z,
                  role,
                  slotIdx,
                  list.length,
                  foregroundCount,
                  project.settings.format,
                  plan.composition,
                  safeBounds,
                );
                if (!overlapsNow(candidate)) {
                  pos = candidate;
                  break;
                }
              }
            }
            occupied.push({ x: pos.x, y: pos.y, offset, role, intentionalOverlap });
          }

          const isCover = role === 'background' && (!entry.transparent || entry.aspect >= 0.85);
          const bounds = resolveHierarchyBounds(
            entry.request?.size,
            role,
            isPrimaryFocal,
            foregroundCount,
            project.settings.format,
            safeBounds,
          );
          const props: Record<string, unknown> = {
            editorLayer: true,
            aspect: Number(entry.aspect.toFixed(3)),
            noAutoMotion: true,
          };
          if (isCover) {
            props.cover = true;
          } else {
            props.maxW = bounds.maxW;
            props.maxH = bounds.maxH;
          }
          if (role === 'background' && entry.asset.type === 'image') {
            props.photoStyle = 'pasted';
          } else if (entry.asset.type === 'image' && entry.transparent) {
            props.photoStyle = 'cutout';
            props.maskAssetRef = entry.asset.id;
          } else if (entry.asset.type === 'image') {
            props.photoStyle = 'pasted';
          }

          const clipDuration = Math.max(1, duration - offset);
          const sanitized =
            role !== 'background'
              ? sanitizeAndCompileKeyframes({
                  rawKeyframes: entry.request?.keyframes,
                  basePos: pos,
                  boxHalf: { hw: bounds.maxW * 0.5, hh: bounds.maxH * 0.5 },
                  clipDuration,
                  fps,
                  safe: safeBounds,
                  // Secondary layers dampen travel if camera or primary hero already moves!
                  suppressLargeTravel:
                    !isPrimaryFocal && (cameraWantsMove || anyChoreographedObject),
                })
              : { keyframes: [], notes: [] };

          if (sanitized.notes.length) keyframeNotes.push(...sanitized.notes);
          if (sanitized.keyframes.length > 0) {
            anyChoreographedObject = true;
          }

          const motionResolved = resolveLayerMotionEffects({
            role,
            layerOrder: layerOrder + slotIdx,
            motionMode: plan.motionMode,
            camera: anyChoreographedObject ? 'locked' : plan.camera,
            motionIntent: entry.request?.motionIntent,
            hasCompiledKeyframes: sanitized.keyframes.length > 0,
            isPrimaryHero: isPrimaryFocal,
            sceneHasChoreographedLayer: anyChoreographedObject,
          });
          if (motionResolved.noEnter) {
            props.noEnter = true;
          }

          const clip = ClipSchema.parse({
            id: `${id}-${role === 'background' ? 'bg' : role === 'midground' ? 'mid' : role}-${slotIdx}`,
            track: 'visual',
            start: start + offset,
            duration: clipDuration,
            assetRef: entry.asset.id,
            transform: {
              x: pos.x,
              y: pos.y,
              scale: 1,
              rotation: 0,
              opacity: 1,
            },
            effects: motionResolved.effects,
            keyframes: sanitized.keyframes,
            props,
          });
          created.push({
            clip,
            offset,
            trigger: entry.request?.trigger?.trim(),
            entry,
            isPrimaryFocal,
          });
          if (role !== 'background') layerOrder++;
        }

        // Beat transitions: fade out earlier hero ONLY when BOTH heroes declare distinct triggers in same zone
        if (role === 'hero' && created.length >= 2) {
          const ordered = [...created].sort((a, b) => a.offset - b.offset);
          const minGap = Math.round(fps * 0.9);
          for (let i = 0; i < ordered.length; i++) {
            const cur = ordered[i]!;
            if (!cur.trigger) continue;
            const next = ordered.slice(i + 1).find((cand) => {
              if (!cand.trigger || cand.trigger === cur.trigger) return false;
              if (cand.offset - cur.offset < minGap) return false;
              const dx = cand.clip.transform.x - cur.clip.transform.x;
              const dy = cand.clip.transform.y - cur.clip.transform.y;
              return Math.hypot(dx, dy) < 0.14;
            });
            if (next) {
              const fadeFrames = Math.round(fps * 0.25);
              cur.clip.duration = Math.max(
                Math.round(fps * 0.6),
                next.offset - cur.offset + fadeFrames,
              );
              cur.clip.effects = [
                ...cur.clip.effects,
                { name: 'fadeOut', params: { duration: 0.25 } },
              ];
            }
          }
        }

        for (const item of created) {
          stagedEntries.push({
            clip: item.clip,
            role,
            essential: Boolean(item.entry.request?.essential) || item.isPrimaryFocal,
            intentionalOverlap:
              Boolean(item.entry.request?.intentionalOverlap) || role === 'accent',
            name: item.entry.asset.name || role,
          });
        }
      }

      // Build Scene Clip with Camera Director & Editorial Transition
      const depthPlanesCount =
        Number(grouped.midground.length > 0) +
        Number(grouped.hero.length > 0) +
        Number(grouped.accent.length > 0);
      const sceneEffects = buildSceneDirectorEffects({
        sceneIndex: index,
        durationInFrames: duration,
        plan,
        hasMultiDepthPlanes: depthPlanesCount >= 2,
        hasChoreographedObject: anyChoreographedObject,
      });
      scenes.clips.push(
        ClipSchema.parse({
          id: id + '-scene',
          track: 'scenes',
          start,
          duration,
          assetRef: hasPreservedBgAsset ? preservedBg!.bgAssetRef! : null,
          effects: sceneEffects,
          props: {
            paper: preservedBg?.paper ?? project.settings.paper,
            color: '#F6EBD0',
            voiceCues: cues,
            staticBackdrop: true,
            ...(hasPreservedBgAsset ? { bgAssetRef: preservedBg!.bgAssetRef } : {}),
            ...(hasPreservedBgAsset && preservedBg?.bgOpacity !== undefined
              ? { bgOpacity: preservedBg.bgOpacity }
              : {}),
          },
        }),
      );

      // Selective Title Clip (ONLY created when Director Plan calls for a title!)
      let createdTitleClip: Clip | undefined;
      if (headline) {
        const pickedStyle = TEXT_STYLES.find((s) => s.name === draft?.textStyle) ?? TEXT_STYLES[0]!;
        const style =
          (grouped.background.length > 0 || hasPreservedBgAsset) && pickedStyle.surface === 'plain'
            ? TEXT_STYLES[0]!
            : pickedStyle;
        const vertical = project.settings.format === '9:16';
        const titlePos =
          plan.titleZone === 'upper-left' && !vertical
            ? { x: 0.34, y: 0.11 }
            : plan.titleZone === 'bottom-safe'
              ? { x: 0.5, y: Math.max(0.55, safeBounds.subtitleTop - 0.08) }
              : plan.titleZone === 'center' && foregroundCount === 0
                ? { x: 0.5, y: 0.46 }
                : { x: 0.5, y: vertical ? 0.12 : 0.1 };
        const titleScale =
          plan.titleMode === 'emphasis-stamp' || plan.titleMode === 'chapter-card'
            ? 0.84
            : plan.titleMode === 'floating-callout'
              ? 0.74
              : 0.78;
        createdTitleClip = ClipSchema.parse({
          id: `${id}-headline`,
          track: 'text',
          start,
          duration,
          assetRef: null,
          transform: {
            x: titlePos.x,
            y: titlePos.y,
            scale: titleScale,
            rotation: 0,
            opacity: 1,
          },
          props: {
            editorLayer: true,
            text: headline,
            textStyle: style,
          },
        });
        textTrack.clips.push(createdTitleClip);
      }

      // STAGE 5: Validate → Sampled Frame Preview Review → Auto-fix → Validate Again
      const validation = validateAndAutoFixScene({
        sceneStart: start,
        sceneDuration: duration,
        format: project.settings.format,
        safe: safeBounds,
        entries: stagedEntries,
        titleClip: createdTitleClip,
        language: project.meta.language,
      });

      for (const staged of stagedEntries) {
        roleTracks[staged.role].clips.push(staged.clip);
      }

      if (draft) {
        const stillValidBaseWarnings = filterActiveAssetWarnings(
          draft.directorReport?.warnings,
          draft.requests,
          draft.matches,
        );
        draft.directorReport = mergeDirectorReports(
          {
            ...draft.directorReport,
            warnings: stillValidBaseWarnings,
          },
          {
            warnings: validation.warnings,
            autoFixes: [...directed.notes, ...roleNotes, ...keyframeNotes, ...validation.autoFixes],
            qualityScore: validation.qualityScore,
          },
        );
      }
    } else {
      const media = draft?.matches.find(
        (match, i) => match && draft.requests[i]?.kind === 'visual',
      );
      scenes.clips.push(
        ClipSchema.parse({
          id: id + '-scene',
          track: 'scenes',
          start,
          duration,
          assetRef: primaryVisual?.id ?? null,
          effects,
          props: {
            template: {
              id:
                supplied?.length ||
                (media && primaryVisual && script.brief?.imageIds?.includes(media.id))
                  ? 'photo'
                  : (draft?.template ?? 'list'),
              title: draft?.onScreen || scene.title,
            },
            voiceCues: cues,
            staticBackdrop: true,
          },
        }),
      );
    }

    if (recording) {
      const ref = prefix + basename(recording.file);
      if (!project.assets.some((asset) => asset.id === ref))
        project.assets.push({
          id: ref,
          file: recording.file,
          type: 'audio',
          name: basename(recording.file),
          license: '',
          source: recording.recorded ? 'recorded' : 'TTS',
        });
      voice.clips.push(
        ClipSchema.parse({
          id: id + '-audio',
          track: 'voice',
          start,
          duration,
          assetRef: ref,
        }),
      );
      if (words.length && !retained.some((track) => track.kind === 'subtitles' && !track.muted))
        subtitles.clips.push(
          ClipSchema.parse({
            id: id + '-words',
            track: 'subtitles',
            start,
            duration,
            props: { subtitles: { words } },
          }),
        );
    }
    start += duration;
  }

  const totalFrames = Math.max(
    1,
    start,
    ...retained.flatMap((track) => track.clips.map((clip) => clip.start + clip.duration)),
  );
  if (primaryMusic && !retained.some((t) => t.kind === 'music' && t.clips.length)) {
    musicTrack.clips.push(
      ClipSchema.parse({
        id: prefix + 'music-bed',
        track: 'music',
        start: 0,
        duration: totalFrames,
        assetRef: primaryMusic.id,
        props: { volume: 0.3, loop: true, fadeIn: 0.8, fadeOut: 1.4 },
      }),
    );
  }
  if (primaryAmbience && !retained.some((t) => t.kind === 'ambience' && t.clips.length)) {
    ambienceTrack.clips.push(
      ClipSchema.parse({
        id: prefix + 'ambience-bed',
        track: 'ambience',
        start: 0,
        duration: totalFrames,
        assetRef: primaryAmbience.id,
        props: { volume: 0.12, loop: true, fadeIn: 0.5, fadeOut: 1.0 },
      }),
    );
  }

  const optionalTracks = [
    bgTrack,
    midTrack,
    heroTrack,
    accentTrack,
    textTrack,
    musicTrack,
    sfxTrack,
    ambienceTrack,
  ].filter((t) => t.clips.length > 0);
  timeline.tracks = retained.concat([scenes, ...optionalTracks, voice, subtitles]);
  timeline.durationInFrames = totalFrames;
}
