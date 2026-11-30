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
  type AssetSize,
  type AssetZone,
} from '../core/project/scriptDraft';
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
const TRANSITIONS = ['paperSlide', 'paperTear', 'paperFlip'] as const;
const BREATHING = ['breathe', 'float', 'sway'] as const;
const ENTRANCES = ['popIn', 'slideIn', 'fadeIn'] as const;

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

function zoneCoords(
  zone: AssetZone,
  format: Project['settings']['format'],
): { x: number; y: number } {
  const vertical = format === '9:16';
  const square = format === '1:1' || format === '4:5';
  const dx = vertical ? 0.17 : square ? 0.19 : 0.2;
  const cy = vertical ? 0.49 : 0.5;
  const dy = vertical ? 0.13 : 0.13;
  switch (zone) {
    case 'left':
      return { x: 0.5 - dx, y: cy };
    case 'right':
      return { x: 0.5 + dx, y: cy };
    case 'top':
      return { x: 0.5, y: cy - dy };
    case 'bottom':
      return { x: 0.5, y: cy + dy };
    case 'upper-left':
      return { x: 0.5 - dx, y: cy - dy };
    case 'upper-right':
      return { x: 0.5 + dx, y: cy - dy };
    case 'lower-left':
      return { x: 0.5 - dx, y: cy + dy };
    case 'lower-right':
      return { x: 0.5 + dx, y: cy + dy };
    default:
      return { x: 0.5, y: cy };
  }
}

function scaleForSize(
  size: AssetSize | undefined,
  role: VisualRole,
  format: Project['settings']['format'],
  fallback: number,
): number {
  if (!size) return fallback;
  const vertical = format === '9:16';
  if (size === 'full' || role === 'background') return 1;
  if (size === 'large') return vertical ? 1.08 : 1.15;
  if (size === 'medium') return vertical ? 0.86 : 0.92;
  if (size === 'small') return vertical ? 0.64 : 0.7;
  return vertical ? 0.45 : 0.5;
}

function layoutSlots(role: VisualRole, count: number, format: Project['settings']['format']) {
  const vertical = format === '9:16';
  if (role === 'background') {
    return [{ x: 0.5, y: 0.5, scale: 1, rot: 0 }];
  }
  if (role === 'midground') {
    if (count === 1)
      return [{ x: 0.5, y: vertical ? 0.47 : 0.5, scale: vertical ? 1.02 : 1.08, rot: 0 }];
    return [
      {
        x: vertical ? 0.34 : 0.3,
        y: vertical ? 0.43 : 0.5,
        scale: vertical ? 0.84 : 0.92,
        rot: 0,
      },
      {
        x: vertical ? 0.66 : 0.7,
        y: vertical ? 0.51 : 0.5,
        scale: vertical ? 0.84 : 0.92,
        rot: 0,
      },
      { x: 0.5, y: vertical ? 0.53 : 0.49, scale: 0.85, rot: 0 },
    ];
  }
  if (role === 'hero') {
    if (count === 1)
      return [{ x: 0.5, y: vertical ? 0.49 : 0.5, scale: vertical ? 0.94 : 1.0, rot: 0 }];
    if (count === 2)
      return vertical
        ? [
            { x: 0.33, y: 0.44, scale: 0.84, rot: 0 },
            { x: 0.67, y: 0.54, scale: 0.84, rot: 0 },
          ]
        : [
            { x: 0.32, y: 0.5, scale: 0.88, rot: 0 },
            { x: 0.68, y: 0.5, scale: 0.88, rot: 0 },
          ];
    return vertical
      ? [
          { x: 0.31, y: 0.41, scale: 0.76, rot: 0 },
          { x: 0.69, y: 0.46, scale: 0.76, rot: 0 },
          { x: 0.5, y: 0.56, scale: 0.82, rot: 0 },
          { x: 0.32, y: 0.58, scale: 0.72, rot: 0 },
        ]
      : [
          { x: 0.28, y: 0.5, scale: 0.8, rot: 0 },
          { x: 0.5, y: 0.49, scale: 0.88, rot: 0 },
          { x: 0.72, y: 0.5, scale: 0.8, rot: 0 },
          { x: 0.4, y: 0.45, scale: 0.74, rot: 0 },
        ];
  }
  return [
    { x: vertical ? 0.7 : 0.66, y: vertical ? 0.36 : 0.39, scale: 0.48, rot: 0 },
    { x: vertical ? 0.3 : 0.34, y: vertical ? 0.58 : 0.39, scale: 0.46, rot: 0 },
    { x: 0.5, y: vertical ? 0.6 : 0.36, scale: 0.46, rot: 0 },
  ];
}

export function syncVoiceTimeline(project: Project, projectDir?: string) {
  const { timeline, script } = project;
  const { fps } = timeline;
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
  const maxVisualLayers = Math.max(2, density.maxLayers - 1);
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

    const multiLayer = matchedVisuals.length >= 2;
    const primaryVisual = matchedVisuals[0]?.asset;

    if (multiLayer) {
      const sceneEffects = [
        ...(index > 0
          ? [{ name: TRANSITIONS[(index - 1) % TRANSITIONS.length]!, params: {}, startFrame: 0 }]
          : []),
        ...effects,
        ...(effects.some((e) => e.name === 'parallax')
          ? []
          : [{ name: 'parallax', params: { distance: 0.025 } }]),
      ];
      scenes.clips.push(
        ClipSchema.parse({
          id: id + '-scene',
          track: 'scenes',
          start,
          duration,
          assetRef: null,
          effects: sceneEffects,
          props: { paper: project.settings.paper, color: '#F6EBD0', voiceCues: cues },
        }),
      );

      const grouped: Record<
        VisualRole,
        { asset: Asset; request?: AssetRequest; transparent: boolean; aspect: number }[]
      > = {
        background: [],
        midground: [],
        hero: [],
        accent: [],
      };
      for (const item of matchedVisuals) {
        const metrics = metricsOf(item.asset);
        const role = classifyVisualRole(item.request, item.asset, metrics.transparent);
        if (role === 'background' && grouped.background.length >= 1)
          grouped.midground.push({ ...item, ...metrics });
        else grouped[role].push({ ...item, ...metrics });
      }
      const roleTracks: Record<VisualRole, Track> = {
        background: bgTrack,
        midground: midTrack,
        hero: heroTrack,
        accent: accentTrack,
      };
      const totalBeats = Math.max(
        1,
        grouped.midground.length + grouped.hero.length + grouped.accent.length,
      );
      let layerOrder = 0;
      for (const role of ['background', 'midground', 'hero', 'accent'] as const) {
        const list = grouped[role];
        const slots = layoutSlots(role, list.length, project.settings.format);
        const created: { clip: Clip; offset: number }[] = [];
        for (const [slotIdx, entry] of list.entries()) {
          const fallbackSlot = slots[slotIdx % slots.length]!;
          const pos =
            role === 'background'
              ? { x: 0.5, y: 0.5 }
              : entry.request?.zone
                ? zoneCoords(entry.request.zone, project.settings.format)
                : { x: fallbackSlot.x, y: fallbackSlot.y };
          const scale = scaleForSize(
            entry.request?.size,
            role,
            project.settings.format,
            fallbackSlot.scale,
          );
          const triggerOffset =
            role === 'background'
              ? 0
              : entry.request?.trigger
                ? cueFrame(words, entry.request.trigger, fps)
                : undefined;
          const cueOffset = role === 'background' ? 0 : cues[layerOrder]?.frame;
          const autoOffset =
            role === 'background'
              ? 0
              : layerOrder === 0
                ? 0
                : Math.min(
                    Math.round(duration * 0.72),
                    Math.round((duration * 0.72 * layerOrder) / totalBeats),
                  );
          const rawOffset = triggerOffset ?? cueOffset ?? autoOffset;
          const offset = Math.min(Math.max(0, duration - 12), Math.max(0, rawOffset));
          const props: Record<string, unknown> = {
            editorLayer: true,
            aspect: Number(entry.aspect.toFixed(3)),
          };
          if (
            (role === 'background' || entry.request?.size === 'full') &&
            (!entry.transparent || entry.aspect >= 0.85)
          ) {
            props.cover = true;
          }
          if (role === 'background' && entry.asset.type === 'image') {
            props.photoStyle = 'pasted';
          } else if (entry.asset.type === 'image' && entry.transparent) {
            props.photoStyle = 'cutout';
            props.maskAssetRef = entry.asset.id;
          } else if (entry.asset.type === 'image') {
            props.photoStyle = 'pasted';
          }
          const clipEffects: Clip['effects'] =
            role === 'background'
              ? [{ name: 'fadeIn', params: {} }]
              : [
                  { name: ENTRANCES[(layerOrder + slotIdx) % ENTRANCES.length]!, params: {} },
                  { name: BREATHING[(layerOrder + slotIdx) % BREATHING.length]!, params: {} },
                ];
          const clip = ClipSchema.parse({
            id: `${id}-${role === 'background' ? 'bg' : role === 'midground' ? 'mid' : role}-${slotIdx}`,
            track: 'visual',
            start: start + offset,
            duration: Math.max(1, duration - offset),
            assetRef: entry.asset.id,
            transform: {
              x: pos.x,
              y: pos.y,
              scale,
              rotation: fallbackSlot.rot,
              opacity: 1,
            },
            effects: clipEffects,
            props,
          });
          created.push({ clip, offset });
          if (role !== 'background') layerOrder++;
        }

        // Beat transitions: if two hero assets occupy the same zone at different spoken beats,
        // fade out the earlier hero smoothly when the next hero enters.
        if (role === 'hero' && created.length >= 2) {
          const ordered = [...created].sort((a, b) => a.offset - b.offset);
          const minGap = Math.round(fps * 0.9);
          for (let i = 0; i < ordered.length; i++) {
            const cur = ordered[i]!;
            const next = ordered.slice(i + 1).find((cand) => {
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

        for (const item of created) roleTracks[role].clips.push(item.clip);
      }

      const headline = (draft?.onScreen || scene.title).trim();
      if (headline) {
        const style = TEXT_STYLES.find((s) => s.name === draft?.textStyle) ?? TEXT_STYLES[0]!;
        textTrack.clips.push(
          ClipSchema.parse({
            id: `${id}-headline`,
            track: 'text',
            start,
            duration,
            assetRef: null,
            transform: {
              x: 0.5,
              y: project.settings.format === '9:16' ? 0.11 : 0.1,
              scale: 0.78,
              rotation: 0,
              opacity: 1,
            },
            props: {
              editorLayer: true,
              text: headline,
              textStyle: style,
            },
          }),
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
