import { renderToStaticMarkup } from 'react-dom/server';
import { VIDEO_FORMATS } from '@core/project/formats';
import {
  sceneRegions,
  sceneSafeRect,
  sceneTemplateMediaRef,
  sceneTemplateSchema,
  type SceneRect,
} from '@core/project/sceneTemplates';
import { projectSubtitleClips, subtitleFrame, subtitleText } from '@core/project/subtitles';
import { poseAt } from '@core/project/timelineEdit';
import { textStyleSchema } from '@core/textStyles';
import { audioPlan } from '@core/project/audio';
import { correctQaSpelling, type QaIssue } from '@core/project/qa';
import type { Clip, Project } from '@core/project/schema';
import {
  fitSceneText,
  measureSceneText,
  SCENE_LEADING,
} from '../render/composition/sceneTypography';
import { SceneTemplateView } from '../render/composition/SceneTemplateView';
import { fontFamilyFor } from '../render/composition/StyledText';
import { layoutSubtitle } from '../render/composition/SubtitleView';
import { sourceIssues } from './scriptDraft';

export type QaAsset = {
  problem?: 'brokenImage' | 'missingAsset';
  review?: string;
  missingGlyphs?: string[];
};
export type QaAudio = {
  silence?: number[];
  musicCuts?: { clipId: string; frame: number; early?: boolean }[];
  loudness?: string;
  unreadable?: string[];
};

const overlapTime = (a: Clip, b: Clip) =>
  a.start < b.start + b.duration && b.start < a.start + a.duration;
const outside = (box: SceneRect, area: SceneRect, margin = 2) =>
  box.x < area.x - margin ||
  box.y < area.y - margin ||
  box.x + box.w > area.x + area.w + margin ||
  box.y + box.h > area.y + area.h + margin;
const overlap = (a: SceneRect, b: SceneRect) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export function scanProjectQa(
  project: Project,
  inspect: (asset: Project['assets'][number]) => QaAsset,
  audio?: QaAudio,
) {
  const { fps, tracks, durationInFrames } = project.timeline;
  const visible = tracks
    .filter((track) => !track.muted)
    .flatMap((track) => track.clips.filter((clip) => !clip.hidden));
  const scenes = visible
    .filter((clip) => clip.track === 'scenes')
    .sort((a, b) => a.start - b.start);
  const templates = scenes.flatMap((clip) => {
    const parsed = sceneTemplateSchema.safeParse(clip.props.template);
    return parsed.success ? [{ clip, scene: parsed.data }] : [];
  });
  const assets = new Map(project.assets.map((asset) => [asset.id, asset]));
  const results = new Map<string, QaIssue>();
  const inspected = new Map<string, QaAsset>();
  const format = project.settings.format;
  const language = project.meta.language;
  const { width, height } = VIDEO_FORMATS[format];
  const unit = Math.min(width, height);
  const safe = sceneSafeRect(format, 'auto');
  const canvas = { x: 0, y: 0, w: width, h: height };
  const captions = projectSubtitleClips(project);
  const captionTop = safe.y + safe.h - unit * 0.2;
  const bottom = (clip: Clip) =>
    captions.some((entry) =>
      entry.cues.some(
        (cue) =>
          entry.clip.start + subtitleFrame(cue.startMs, fps) < clip.start + clip.duration &&
          entry.clip.start + subtitleFrame(cue.endMs, fps) > clip.start,
      ),
    )
      ? captionTop
      : undefined;
  function add(
    code: QaIssue['code'],
    level: QaIssue['level'],
    clip?: Clip,
    detail?: string,
    fix?: QaIssue['fix'],
    frame = clip?.start ?? 0,
    sceneId?: string,
  ) {
    const key = JSON.stringify([code, clip?.id, detail, sceneId, clip ? undefined : frame]);
    if (!results.has(key))
      results.set(key, {
        code,
        level,
        clipId: clip?.id,
        frame: Math.min(durationInFrames - 1, frame),
        detail,
        fix: clip?.locked ? undefined : fix,
        sceneId,
      });
  }
  function checkAsset(ref: string, clip: Clip, copy = '') {
    const asset = assets.get(ref);
    if (!asset) {
      add('missingAsset', 'block', clip, ref);
      return;
    }
    if (!inspected.has(ref)) inspected.set(ref, inspect(asset));
    const checked = inspected.get(ref)!;
    const expected =
      clip.track === 'visual' || clip.track === 'scenes'
        ? ['image', 'svg']
        : clip.track === 'text' || clip.track === 'subtitles'
          ? ['font']
          : ['audio'];
    if (!expected.includes(asset.type) || audio?.unreadable?.includes(ref)) {
      add(
        expected.includes('image') ? 'brokenImage' : 'missingAsset',
        'block',
        clip,
        asset.name || ref,
      );
      return;
    }
    if (checked.problem) add(checked.problem, 'block', clip, asset.name || ref);
    if (checked.review && checked.review !== 'approved')
      add('unreviewedAsset', 'block', clip, asset.name || ref);
    if (checked.missingGlyphs?.some((char) => copy.normalize('NFC').includes(char)))
      add('fontGlyphs', 'fix', clip, asset.name || ref, 'fallbackFont');
    if (
      !['user', 'recorded', 'TTS'].includes(asset.source) &&
      (!asset.license.trim() || /^(unknown|unlicensed|chưa xác định)$/iu.test(asset.license.trim()))
    )
      add('license', 'tip', clip, asset.name || ref);
  }
  function overlayClaims(clip: Clip, copy: string) {
    if (project.meta.demo && !project.script.promptVersion) return;
    const sceneIndex = scenes.findLastIndex((scene) => scene.start <= clip.start);
    const scene = project.script.scenes[sceneIndex];
    const claims = scene?.draft?.claims ?? [];
    const issues = sourceIssues(
      {
        title: '',
        narration: '',
        onScreen: copy.replace(/\b(?:9:16|16:9|1:1|4:5)\b/gu, ''),
        claims,
      },
      project,
    );
    if (issues.length) add('unsupportedClaims', 'block', clip, issues.join(', '));
  }
  const titles: {
    clip: Clip;
    frames: Map<number, SceneRect>;
    boxAt: (frame: number) => SceneRect;
  }[] = [];
  for (const clip of visible) {
    const template = templates.find((entry) => entry.clip === clip)?.scene;
    const titleVisible =
      clip.track === 'text' &&
      (clip.props.editorLayer ||
        !templates.some(
          (entry) =>
            entry.clip.start <= clip.start &&
            entry.clip.start + entry.clip.duration >= clip.start + clip.duration,
        ));
    const clipCaptions = captions.find((entry) => entry.clip === clip || entry.clip.id === clip.id);
    const copy = clipCaptions
      ? clipCaptions.cues.map((cue) => subtitleText(cue.words)).join(' ')
      : [clip.props.text, clip.props.subtitle]
          .filter((part) => typeof part === 'string')
          .join('\n');
    if (clip.assetRef && (clip.track !== 'text' || titleVisible))
      checkAsset(clip.assetRef, clip, copy);
    else if (!clip.assetRef && ['voice', 'music', 'sfx', 'ambience'].includes(clip.track))
      add('missingAsset', 'block', clip);
    if (
      clip.track === 'visual' &&
      typeof clip.props.maskAssetRef === 'string' &&
      clip.props.photoStyle === 'cutout'
    )
      checkAsset(clip.props.maskAssetRef, clip);
    if (clip.track === 'scenes') {
      if (clip.duration / fps < 2) add('shortScene', 'fix', clip);
      if (clip.duration / fps > 10) add('longScene', 'fix', clip);
    }
    if (template) {
      if (['photo', 'map'].includes(template.id) && !sceneTemplateMediaRef(template, clip.assetRef))
        add('missingAsset', 'fix', clip, template.id);
      const markup = renderToStaticMarkup(
        <SceneTemplateView
          scene={template}
          format={format}
          locale={language}
          contentBottom={bottom(clip)}
        />,
      );
      if (markup.includes('data-truncated="true"')) add('textOverflow', 'block', clip);
      const spellText = [
        template.title,
        template.subtitle,
        template.value,
        ...template.items.flatMap(({ label, text }) => [label, text]),
        ...template.series.map(({ label }) => label),
      ].join('\n');
      if (correctQaSpelling(spellText, language) !== spellText) add('spelling', 'tip', clip);
      overlayClaims(clip, [spellText, ...template.series.map(({ value }) => value)].join('\n'));
    }
    if (!clipCaptions && !titleVisible) continue;
    if (titleVisible) overlayClaims(clip, copy);
    if (correctQaSpelling(copy, language) !== copy)
      add('spelling', 'tip', clip, undefined, titleVisible ? 'spelling' : undefined);
    if (clipCaptions) {
      for (const cue of clipCaptions.cues) {
        const layout = layoutSubtitle(
          cue,
          safe.w - unit * 0.056,
          unit * 0.058,
          fontFamilyFor(clipCaptions.subtitle.font),
        );
        if (layout.size < 12 || layout.lines.length > 2)
          add(
            'textOverflow',
            'fix',
            clip,
            undefined,
            undefined,
            clip.start + subtitleFrame(cue.startMs, fps),
          );
      }
    }
    if (!titleVisible || !copy.trim() || clip.transform.opacity === 0) continue;
    const style = textStyleSchema.safeParse(clip.props.textStyle).data;
    const title = String(clip.props.text ?? '');
    const subtitle = String(clip.props.subtitle ?? '');
    const safeHeight = Math.min(safe.h, (bottom(clip) ?? Infinity) - safe.y);
    const titleHeight = Math.min(safeHeight * 0.34, unit * 0.3);
    const bounds = (text: string, h: number) => {
      const measure = (value: string, size: number) =>
        measureSceneText(value, size, 800, fontFamilyFor(style?.font ?? ''));
      const fit = fitSceneText(text, safe.w * 0.85, h * 0.74, h * 0.62, measure);
      if (fit.overflow) add('textOverflow', 'block', clip);
      return {
        width: Math.min(
          safe.w,
          Math.max(
            safe.w * 0.33,
            ...fit.lines.map((line) => measure(line, fit.fontSize) + fit.fontSize * 0.72),
          ),
        ),
        height: Math.min(h, (fit.lines.length * SCENE_LEADING + 0.52) * fit.fontSize),
      };
    };
    const titleBox = style
      ? bounds(title, titleHeight * (subtitle ? 0.72 : 1))
      : { width: measureSceneText(title, unit * 0.085, 800) + unit * 0.08, height: unit * 0.13 };
    const subtitleBox = subtitle
      ? style
        ? bounds(subtitle, titleHeight * 0.28)
        : {
            width: measureSceneText(subtitle, unit * 0.034, 600) + unit * 0.06,
            height: unit * 0.065,
          }
      : { width: 0, height: 0 };
    const w = Math.max(titleBox.width, subtitleBox.width);
    const h = subtitle
      ? style
        ? titleHeight
        : titleBox.height + subtitleBox.height + unit * 0.02
      : titleBox.height;
    const boxAt = (frame: number) => {
      const pose = poseAt(clip, frame - clip.start);
      const top = style
        ? Math.max(
            safe.y,
            Math.min(safe.y + safeHeight - titleHeight, pose.y * height - titleHeight / 2),
          )
        : Math.min(pose.y * height - unit * 0.09, (bottom(clip) ?? Infinity) - unit * 0.25);
      const angle = (pose.rotation * Math.PI) / 180;
      const rw = (Math.abs(Math.cos(angle)) * w + Math.abs(Math.sin(angle)) * h) * pose.scale;
      const rh = (Math.abs(Math.cos(angle)) * h + Math.abs(Math.sin(angle)) * w) * pose.scale;
      return {
        x: pose.x * width - rw / 2 + (style ? safe.x + safe.w / 2 - width / 2 : 0),
        y: top + (style && !subtitle ? titleHeight : h) / 2 - rh / 2,
        w: rw,
        h: rh,
      };
    };
    const frames = new Map(
      [0, ...clip.keyframes.map(({ frame }) => frame), clip.duration - 1]
        .filter((frame) => frame < clip.duration)
        .map((frame) => [clip.start + frame, boxAt(clip.start + frame)]),
    );
    for (const [frame, box] of frames) {
      if (w > width * 1.03) add('textOverflow', 'block', clip, undefined, undefined, frame);
      else if (outside(box, style ? { ...safe, h: safeHeight } : canvas, unit * 0.018))
        add('textClipped', 'block', clip, undefined, 'centerText', frame);
      else if (outside(box, safe, unit * 0.026))
        add('safeArea', 'fix', clip, undefined, 'centerText', frame);
    }
    titles.push({ clip, frames, boxAt });
  }
  for (const [index, title] of titles.entries()) {
    for (const other of titles.slice(index + 1)) {
      if (!overlapTime(title.clip, other.clip)) continue;
      const start = Math.max(title.clip.start, other.clip.start);
      const end = Math.min(
        title.clip.start + title.clip.duration,
        other.clip.start + other.clip.duration,
      );
      for (const frame of [start, ...title.frames.keys(), ...other.frames.keys()]) {
        if (frame < start || frame >= end) continue;
        const a = title.boxAt(frame),
          b = other.boxAt(frame);
        if (overlap(a, b) >= Math.min(a.w * a.h, b.w * b.h) * 0.4)
          add('textOverlap', 'fix', other.clip, undefined, undefined, frame);
      }
    }
    for (const { clip, scene } of templates) {
      if (!overlapTime(title.clip, clip) || !title.clip.props.editorLayer) continue;
      const area = sceneRegions(format, scene.variant, scene.platform, bottom(clip));
      const frame = Math.max(title.clip.start, clip.start);
      const box = title.boxAt(frame);
      if (
        [
          area.heading,
          ...(['map', 'photo', 'bar', 'line', 'pie'].includes(scene.id) ? [area.content] : []),
        ].some((region) => overlap(box, region) >= box.w * box.h * 0.65)
      )
        add('textOverlap', 'fix', title.clip, undefined, undefined, frame);
    }
  }
  for (const [index, scene] of project.script.scenes.entries()) {
    const clip =
      scenes.find(({ id }) => id === scene.id || id === `voice-pipeline-${index}-scene`) ??
      scenes[index];
    const text = {
      title: scene.title,
      narration: scene.narration,
      onScreen: scene.draft?.onScreen ?? '',
      claims: scene.draft?.claims ?? [],
    };
    const facts = sourceIssues(text, project);
    if (facts.length)
      add('unsupportedClaims', 'block', clip, facts.join(', '), undefined, clip?.start, scene.id);
    if (correctQaSpelling(text.narration, language) !== text.narration)
      add('spelling', 'tip', clip, undefined, undefined, clip?.start, scene.id);
    if (
      scene.draft?.requests.some(
        (request, i) =>
          !scene.draft?.matches[i] &&
          (request.kind === 'visual'
            ? !clip?.assetRef &&
              !visible.some(
                (candidate) =>
                  candidate.track === 'visual' &&
                  candidate.assetRef &&
                  clip &&
                  overlapTime(clip, candidate),
              )
            : !visible.some(
                (candidate) =>
                  candidate.track === request.kind &&
                  candidate.assetRef &&
                  clip &&
                  overlapTime(clip, candidate),
              )),
      )
    )
      add('missingAsset', 'fix', clip, undefined, undefined, clip?.start, scene.id);
  }
  for (const post of project.script.posts ?? [])
    if (post.issues.length) add('unsupportedClaims', 'fix', undefined, post.issues.join(', '));
  for (const frame of audio?.silence ?? [])
    add('silence', 'fix', undefined, undefined, undefined, frame);
  if (audio?.loudness) add('loudness', 'fix', undefined, audio.loudness);
  for (const clip of visible) {
    const abrupt = audio?.musicCuts?.find(({ clipId }) => clipId === clip.id);
    if (clip.track === 'music' && abrupt)
      add('musicCut', 'fix', clip, undefined, abrupt.early ? undefined : 'fadeMusic', abrupt.frame);
  }
  if (
    !audioPlan(project).clips.length &&
    project.script.scenes.some(({ narration }) => narration.trim())
  )
    add('silence', 'fix');
  return [...results.values()].sort((a, b) => a.frame - b.frame);
}
