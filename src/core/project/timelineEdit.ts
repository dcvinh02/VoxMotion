import { textStyleSchema, type TextStyle } from '../textStyles';
import {
  ClipSchema,
  TRACK_KINDS,
  TrackSchema,
  type Clip,
  type Project,
  type TrackKind,
} from './schema';

export type Cut = Project['timeline'];
export type Pose = Clip['transform'];
export function lanes(cut: Cut): Cut {
  return {
    ...cut,
    tracks: TRACK_KINDS.flatMap((kind) => {
      const found = cut.tracks.filter((t) => t.kind === kind).sort((a, b) => a.depth - b.depth);
      return found.length ? found : [TrackSchema.parse({ id: 'lane-' + kind, kind })];
    }),
  };
}
export function newClip(kind: TrackKind, start: number, duration: number) {
  return ClipSchema.parse({ id: crypto.randomUUID(), track: kind, start, duration });
}
export function poseAt(clip: Clip, frame: number): Pose {
  const pose = { ...clip.transform };
  for (const param of Object.keys(pose) as (keyof Pose)[]) {
    const keys = clip.keyframes.filter((k) => k.param === param).sort((a, b) => a.frame - b.frame);
    const prev = keys.findLast((k) => k.frame <= frame);
    const next = keys.find((k) => k.frame > frame);
    if (!next) {
      if (prev) pose[param] = prev.value;
      continue;
    }
    const a = prev?.value ?? pose[param];
    let u = (frame - (prev?.frame ?? 0)) / (next.frame - (prev?.frame ?? 0));
    if (next.easing === 'easeIn') u *= u;
    else if (next.easing === 'easeOut') u = 1 - (1 - u) ** 2;
    else if (next.easing === 'easeInOut') u = u * u * (3 - 2 * u);
    pose[param] = a + (next.value - a) * u;
  }
  return pose;
}
export type KeyframeEasing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';

export function keyPose(
  clip: Clip,
  frame: number,
  values: Partial<Pose>,
  easing: KeyframeEasing = 'easeInOut',
) {
  for (const [param, value] of Object.entries(values)) {
    clip.keyframes = clip.keyframes.filter((k) => k.param !== param || k.frame !== frame);
    clip.keyframes.push({ param, frame, value, easing });
  }
}

export function setKeyframeEasing(clip: Clip, frame: number, easing: KeyframeEasing) {
  for (const kf of clip.keyframes) {
    if (kf.frame === frame) kf.easing = easing;
  }
}

export function removeKeyframeAt(clip: Clip, frame: number) {
  clip.keyframes = clip.keyframes.filter((k) => k.frame !== frame);
}
export function sliceClip(clip: Clip, from: number, to: number, fps: number): Clip {
  const result = structuredClone(clip);
  result.start += from;
  result.duration = to - from;
  result.transform = poseAt(clip, from);
  result.keyframes = clip.keyframes
    .filter((k) => k.frame >= from && k.frame < to)
    .map((k) => ({ ...k, frame: k.frame - from }));
  if (clip.keyframes.length && to < clip.duration)
    keyPose(result, result.duration - 1, poseAt(clip, to - 1));
  result.props.trim = Number(clip.props.trim ?? 0) + from / fps;
  const sub = result.props.subtitles as { words: { startMs: number; endMs: number }[] } | undefined;
  if (sub) {
    const offset = (from * 1000) / fps,
      end = Math.floor((to * 1000) / fps);
    sub.words = sub.words
      .filter((w) => w.endMs > offset && w.startMs < end)
      .map((w) => ({
        ...w,
        startMs: Math.max(0, Math.round(w.startMs - offset)),
        endMs: Math.min(
          Math.floor((result.duration * 1000) / fps),
          Math.round(Math.min(end, w.endMs) - offset),
        ),
      }))
      .filter((w) => w.endMs > w.startMs);
    if (!sub.words.length) delete result.props.subtitles;
  }
  return result;
}
export function snapFrame(frame: number, markers: number[], tolerance: number) {
  let nearest = frame,
    distance = tolerance + 1;
  for (const n of markers)
    if (Math.abs(n - frame) < distance) {
      distance = Math.abs(n - frame);
      nearest = n;
    }
  return nearest;
}

export class EditHistory<T> {
  private past: T[] = [];
  private future: T[] = [];
  constructor(public current: T) {}
  get canUndo() {
    return !!this.past.length;
  }
  get canRedo() {
    return !!this.future.length;
  }
  push(next: T) {
    this.past.push(this.current);
    this.current = next;
    this.future = [];
  }
  undo() {
    if (this.canUndo) {
      this.future.push(this.current);
      this.current = this.past.pop()!;
    }
  }
  redo() {
    if (this.canRedo) {
      this.past.push(this.current);
      this.current = this.future.pop()!;
    }
  }
}

/** Replace only the clip's content. Timing, animation and transform stay on the clip. */
export function replaceContent(
  clip: Clip,
  asset: Project['assets'][number] | undefined,
  style?: TextStyle,
) {
  clip.assetRef = asset?.id ?? null;
  if (style) {
    const previous = textStyleSchema.safeParse(clip.props.textStyle).data;
    clip.props.textStyle = previous
      ? { ...style, enter: previous.enter, exit: previous.exit }
      : style;
    clip.props.text ??= style.name;
  }
  if (clip.track === 'scenes') {
    if (clip.props.template) {
      clip.props.template = {
        ...(clip.props.template as object),
        id: 'photo',
        approvedMapRef: undefined,
      };
    } else {
      clip.props.bgAssetRef = asset?.id ?? null;
      clip.props.staticBackdrop = true;
    }
  }
  if (clip.track === 'subtitles' && asset)
    clip.props.subtitles = {
      ...(clip.props.subtitles as object),
      font: asset.id,
      words: (clip.props.subtitles as { words?: unknown[] } | undefined)?.words ?? [],
    };
  clip.props.editorLayer = true;
}
