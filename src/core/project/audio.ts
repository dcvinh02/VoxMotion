import { z } from 'zod';
import type { Project } from './schema';
import { MOTIONS, motionName } from '../motion';

export const DEFAULT_LUFS = -14;
export const loudnessSchema = z.number().min(-24).max(-10);
export const SFX_KINDS = ['pop', 'whoosh', 'paper', 'impact'] as const;
export const audioAssetSchema = z.object({
  bpm: z.number().min(30).max(300).optional(),
  beatOffset: z.number().min(0).max(30).optional(),
  sfx: z.enum(SFX_KINDS).optional(),
});
const number = (value: unknown, fallback: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(0, value))
    : fallback;

export function audioPlan(project: Project) {
  const { fps, durationInFrames, tracks } = project.timeline;
  const duration = durationInFrames / fps;
  const assets = new Map(
    project.assets.filter((asset) => asset.type === 'audio').map((asset) => [asset.id, asset]),
  );
  const audible = tracks.filter((track) => !track.muted);
  const clips = audible.flatMap((track) => {
    if (
      track.kind !== 'voice' &&
      track.kind !== 'music' &&
      track.kind !== 'sfx' &&
      track.kind !== 'ambience'
    )
      return [];
    return track.clips.flatMap((clip) => {
      const asset = assets.get(clip.assetRef ?? '');
      const gain = track.volume * number(clip.props.volume, 1, 4);
      if (clip.hidden || clip.props.muted || !asset || gain === 0) return [];
      return [
        {
          asset,
          kind: track.kind,
          at: clip.start / fps,
          length: clip.duration / fps,
          gain,
          fadeIn: number(clip.props.fadeIn, 0.015, 20),
          fadeOut: number(clip.props.fadeOut, 0.03, 20),
          loop: typeof clip.props.loop === 'boolean' ? clip.props.loop : track.kind === 'music',
          trim: number(clip.props.trim, 0, 7200),
        },
      ];
    });
  });
  const sfxTrack = tracks.filter(({ kind }) => kind === 'sfx');
  const sfxGain = sfxTrack.length ? (audible.find(({ kind }) => kind === 'sfx')?.volume ?? 0) : 1;
  const effects = audible
    .filter(({ kind }) => kind === 'scenes' || kind === 'visual' || kind === 'text')
    .flatMap((track) =>
      track.clips
        .filter((clip) => !clip.hidden && !clip.props.muted)
        .flatMap((clip) =>
          clip.effects.flatMap(({ name, startFrame = 0 }) => {
            const known = motionName(name);
            if (!known) return [];
            const group = MOTIONS[known].group;
            const sfx =
              group === 'transition'
                ? 'paper'
                : group === 'accent'
                  ? 'impact'
                  : group === 'enter'
                    ? known === 'popIn'
                      ? 'pop'
                      : 'whoosh'
                    : null;
            return sfx && startFrame < clip.duration
              ? [{ at: (clip.start + startFrame) / fps, sfx }]
              : [];
          }),
        ),
    )
    .sort((a, b) => a.at - b.at);
  let last = -Infinity;
  for (const event of effects) {
    if (
      !sfxGain ||
      event.at - last < 0.35 ||
      clips.some((clip) => clip.kind === 'sfx' && Math.abs(clip.at - event.at) < 0.35)
    )
      continue;
    const asset = [...assets.values()].find((candidate) => candidate.audio?.sfx === event.sfx);
    if (!asset || event.at >= duration) continue;
    clips.push({
      asset,
      kind: 'sfx',
      at: event.at,
      length: Math.min(0.45, duration - event.at),
      gain: sfxGain * 0.5,
      fadeIn: 0.006,
      fadeOut: 0.045,
      loop: false,
      trim: 0,
    });
    last = event.at;
  }
  return { duration, clips };
}
