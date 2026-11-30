import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { cueFrame, originalWordTimes, type WordTime } from '../core/speech/voiceTiming';
import type { NormalizedSpeech } from '../core/speech/normalize';
import { ClipSchema, TrackSchema, type Project, type Track } from '../core/project/schema';
import type { VoiceChoice, VoiceProgress } from '../core/project/scriptEditor';
import { ProviderError, type Speech } from '../providers';
import type { AiService } from './ai-service';
import { audioDuration, audioPreview } from '../audio/decode';
import { alignRecording } from './voiceAlignment';

export type VoiceRuntime = {
  binaries?: string | null;
  progress?: (value: VoiceProgress) => void;
  align?: (
    input: string,
    language: string,
    seconds: number,
    progress: (n: number) => void,
  ) => Promise<WordTime[]>;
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
) {
  const existing = cachedVoice(dir, hash);
  if (existing) return existing;
  const path = cacheFile(dir, hash);
  const current = inFlight.get(path);
  if (current) return current;
  const pending = (async () => {
    let speech: Speech;
    try {
      speech = await ai.synthesize(voice.provider, { ...voice, text });
    } catch (error) {
      if (!(error instanceof ProviderError) || error.code !== 'network') throw error;
      await delay(350);
      speech = await ai.synthesize(voice.provider, { ...voice, text });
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
  } else cached = await synthesized(dataDir, hash, voice, text.spoken, ai);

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
      const observed = await (runtime.align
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
      words = originalWordTimes(text, observed, durationMs);
      if (words.length < Math.max(1, Math.ceil(expected / 2)))
        throw new ProviderError('alignmentFailed');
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
export function syncVoiceTimeline(project: Project) {
  const { timeline, script } = project;
  const { fps } = timeline;
  const retained = timeline.tracks.filter((track) => !track.id.startsWith(prefix));
  const generated: Track[] = (['scenes', 'voice', 'subtitles'] as const).map((kind) =>
    TrackSchema.parse({ id: prefix + kind, kind, clips: [] }),
  );
  const [scenes, voice, subtitles] = generated as [Track, Track, Track];
  const visualTrack = TrackSchema.parse({
    id: prefix + 'visual',
    kind: 'visual',
    depth: 1,
    clips: [],
  });
  const soundTracks = (['music', 'sfx', 'ambience'] as const).map((kind) =>
    TrackSchema.parse({ id: prefix + kind, kind, clips: [] }),
  );
  const oldAudio = new Set(
    project.assets.filter((asset) => asset.id.startsWith(prefix)).map((asset) => asset.id),
  );
  project.assets = project.assets.filter(
    (asset) =>
      !oldAudio.has(asset.id) ||
      retained.some((track) => track.clips.some((clip) => clip.assetRef === asset.id)),
  );
  let start = 0;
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
    const media = draft?.matches.find((match, i) => match && draft.requests[i]?.kind === 'visual');
    const supplied = script.brief?.attachments;
    const attached = supplied?.length
      ? project.assets.find((a) => a.id === 'input-' + supplied[index % supplied.length]!.id)
      : undefined;
    const visual =
      attached ??
      (media ? project.assets.find((asset) => asset.id === 'library-' + media.id) : undefined);
    scenes.clips.push(
      ClipSchema.parse({
        id: id + '-scene',
        track: 'scenes',
        start,
        duration,
        assetRef: visual?.id,
        effects,
        props: {
          template: {
            id:
              attached ||
              (media &&
                visual &&
                (visual.libraryAssetId || script.brief?.imageIds?.includes(media.id)))
                ? 'photo'
                : (draft?.template ?? 'list'),
            title: draft?.onScreen || scene.title,
          },
          voiceCues: cues,
        },
      }),
    );
    for (const [slot, request] of (draft?.requests ?? []).entries()) {
      const selection = draft?.matches[slot];
      if (
        request.kind === 'visual' &&
        selection &&
        ('library-' + selection.id !== visual?.id ||
          (scenes.clips.at(-1)?.props.template as { id?: string })?.id !== 'photo')
      ) {
        const asset = project.assets.find(
          (candidate) => candidate.id === 'library-' + selection.id,
        );
        if (asset && (asset.type === 'image' || asset.type === 'svg')) {
          visualTrack.clips.push(
            ClipSchema.parse({
              id: id + '-visual-' + slot,
              track: 'visual',
              start,
              duration,
              assetRef: asset.id,
              transform: { x: 0.73, y: 0.57, scale: 0.63 },
              props: { editorLayer: true },
            }),
          );
        }
      }
      const track = soundTracks.find((candidate) => candidate.kind === request.kind);
      const match = draft?.matches[slot];
      if (!track || !match) continue;
      const asset = project.assets.find(
        (candidate) => candidate.id === 'library-' + match.id && candidate.type === 'audio',
      );
      if (asset)
        track.clips.push(
          ClipSchema.parse({
            id: id + '-sound-' + slot,
            track: track.kind,
            start,
            duration,
            assetRef: asset.id,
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
  timeline.tracks = retained.concat(
    generated,
    visualTrack.clips.length ? [visualTrack] : [],
    soundTracks.filter((track) => track.clips.length),
  );
  timeline.durationInFrames = Math.max(
    1,
    start,
    ...retained.flatMap((track) => track.clips.map((clip) => clip.start + clip.duration)),
  );
}
