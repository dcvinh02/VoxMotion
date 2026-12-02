import { poseAt } from '../../core/project/timelineEdit';
import {
  projectSubtitleClips,
  subtitleCueAt,
  subtitleFrame,
  type SubtitleCue,
  type Subtitle,
} from '../../core/project/subtitles';
import { SubtitleView } from './SubtitleView';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  AbsoluteFill,
  Img,
  Sequence,
  useCurrentFrame,
  useDelayRender,
  useVideoConfig,
} from 'remotion';
import { type Clip, type Project } from '../../core/project/schema';
import {
  clipMotion,
  defaultBreathing,
  entranceDelays,
  evaluateMotion,
  motionName,
  MOTIONS,
} from '../../core/motion';
import { motionStyle, paperTransitionStyle } from './motionStyle';
import { FONT_FAMILY } from './fonts';
import { paperMaterial } from '../../core/paper';
import { PaperLayer } from './PaperLayer';
import { paperSeed } from './paperTexture';
import {
  sceneTemplateMediaRef,
  sceneTemplateSchema,
  type SceneTemplate,
} from '../../core/project/sceneTemplates';
import { StyledText, loadStyleFont } from './StyledText';
import { FONT_ID, textStyleSchema, type TextStyle } from '../../core/textStyles';
import { sceneSafeRect } from '../../core/project/sceneTemplates';
import { SceneTemplateView } from './SceneTemplateView';
import type { VoxVideoProps } from '../compositionProps';

const INK = '#111111';
const YELLOW = '#F5C518';

function SceneBackground({ clip, project, base }: { clip: Clip; project: Project; base: string }) {
  const settings = project.settings;
  const name = clip.props.paper ?? settings.paper;
  const material = paperMaterial(name, settings.customPapers);
  const color =
    name === 'cream' && typeof clip.props.color === 'string' ? clip.props.color : material.color;
  const still = clip.props.staticBackdrop === true;
  const bgRef =
    typeof clip.props.bgAssetRef === 'string' && clip.props.bgAssetRef
      ? clip.props.bgAssetRef
      : !clip.props.template && clip.assetRef
        ? clip.assetRef
        : null;
  const bgAsset = bgRef
    ? project.assets.find((a) => a.id === bgRef && (a.type === 'image' || a.type === 'svg'))
    : undefined;
  const bgSrc = bgAsset ? assetUrl(project, base, bgAsset.id) : null;
  const bgOpacity =
    typeof clip.props.bgOpacity === 'number' && Number.isFinite(clip.props.bgOpacity)
      ? Math.min(1, Math.max(0, clip.props.bgOpacity))
      : 1;
  return (
    <AbsoluteFill style={{ backgroundColor: color }}>
      <PaperLayer
        seed={paperSeed(clip.id)}
        material={{ ...material, color }}
        intensity={settings.paperIntensity}
        depth={0}
        jitterScale={still || Boolean(bgSrc) ? 0 : 1}
        style={{ position: 'absolute', inset: still || Boolean(bgSrc) ? 0 : '-3%' }}
      />
      {bgSrc && (
        <AbsoluteFill style={{ opacity: bgOpacity, overflow: 'hidden' }}>
          <Img
            src={bgSrc}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
            }}
          />
        </AbsoluteFill>
      )}
      <AbsoluteFill
        style={{
          background: bgSrc
            ? 'radial-gradient(ellipse at 50% 42%, transparent 62%, rgba(20,16,8,0.18) 100%)'
            : 'radial-gradient(ellipse at 50% 40%, transparent 55%, rgba(60,40,10,0.22) 100%)',
        }}
      />
    </AbsoluteFill>
  );
}

function SceneTransition({ clip, intensity }: { clip: Clip; intensity: number }) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  for (const effect of clip.effects) {
    const name = motionName(effect.name);
    if (!name || MOTIONS[name].group !== 'transition') continue;
    const start = effect.startFrame ?? 0;
    if (frame < start) continue;
    const motion = evaluateMotion(name, frame - start, effect.params, {
      duration: Math.max(1, clip.duration - start),
      keyframes: clip.keyframes,
    });
    if (motion.opacity === 0 || motion.scaleX === 0 || Math.abs(motion.x) >= 1.2) return null;
    return (
      <AbsoluteFill style={{ perspective: width * 1.7 }}>
        <AbsoluteFill style={paperTransitionStyle(name, motion, width, height)}>
          <PaperLayer
            seed={paperSeed(clip.id)}
            intensity={intensity}
            depth={6}
            material={{ ...paperMaterial('kraft'), color: YELLOW }}
            style={{ position: 'absolute', inset: '-2%' }}
          />
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }
  return null;
}

function sceneCamera(clip: Clip | undefined, frame: number, depth?: number) {
  return clipMotion(
    {
      duration: clip?.duration ?? 1,
      keyframes: clip?.keyframes ?? [],
      effects: (clip?.effects ?? []).flatMap((effect) => {
        const name = motionName(effect.name);
        if (name === 'parallax')
          return depth === undefined
            ? []
            : [
                {
                  ...effect,
                  params: {
                    distance: 0.03,
                    depth: Math.min(1, Math.max(-1, (depth - 2) / 4)),
                    ...effect.params,
                  },
                },
              ];
        return depth === undefined && name && MOTIONS[name].group === 'camera' ? [effect] : [];
      }),
    },
    frame - (clip?.start ?? 0),
  );
}

/** Layered cut-paper shapes with soft drop shadows. */
function PaperShape({
  clip,
  depth,
  project,
  base,
  delay,
}: {
  clip: Clip;
  depth: number;
  project: Project;
  base: string;
  delay: number;
}) {
  const frame = useCurrentFrame();
  clip = { ...clip, transform: poseAt(clip, frame) };
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height);
  const size = unit * 0.42 * clip.transform.scale;
  const cover = clip.props.cover === true;
  const rawAspect =
    typeof clip.props.aspect === 'number' &&
    Number.isFinite(clip.props.aspect) &&
    clip.props.aspect > 0
      ? clip.props.aspect
      : 1;
  const aspect = Math.max(0.42, Math.min(2.4, rawAspect));
  const maxWProp =
    typeof clip.props.maxW === 'number' && Number.isFinite(clip.props.maxW) && clip.props.maxW > 0
      ? clip.props.maxW
      : undefined;
  const maxHProp =
    typeof clip.props.maxH === 'number' && Number.isFinite(clip.props.maxH) && clip.props.maxH > 0
      ? clip.props.maxH
      : undefined;
  let boxW: number;
  let boxH: number;
  if (cover) {
    boxW = width;
    boxH = height;
  } else if (maxWProp !== undefined && maxHProp !== undefined) {
    const limitW = maxWProp * width * clip.transform.scale;
    const limitH = maxHProp * height * clip.transform.scale;
    if (limitW / limitH > aspect) {
      boxH = limitH;
      boxW = limitH * aspect;
    } else {
      boxW = limitW;
      boxH = limitW / aspect;
    }
  } else {
    boxW = Math.min(width * 0.9, size * Math.sqrt(aspect));
    boxH = Math.min(height * 0.78, size / Math.sqrt(aspect));
  }
  const shape = String(clip.props.shape ?? 'sun');
  const asset = project.assets.find((candidate) => candidate.id === clip.assetRef);
  const src =
    asset && ['image', 'svg'].includes(asset.type) ? assetUrl(project, base, asset.id) : null;

  // Full-bleed background cover renders rock-solid & flat (zero tilt, zero tape, zero shake!).
  const flipX = clip.props.flipX === true ? -1 : 1;
  const flipY = clip.props.flipY === true ? -1 : 1;
  if (cover && src) {
    const fadeEffects = clip.effects.filter((e) => motionName(e.name) === 'fadeIn');
    const bgMotion = fadeEffects.length
      ? clipMotion({ ...clip, effects: fadeEffects }, frame, 0)
      : { opacity: 1 };
    const dx = (clip.transform.x - 0.5) * width;
    const dy = (clip.transform.y - 0.5) * height;
    const hasBgTransform =
      dx !== 0 ||
      dy !== 0 ||
      clip.transform.scale !== 1 ||
      clip.transform.rotation !== 0 ||
      flipX !== 1 ||
      flipY !== 1;
    return (
      <AbsoluteFill
        style={{
          opacity: bgMotion.opacity * clip.transform.opacity,
          overflow: 'hidden',
        }}
      >
        <Img
          src={src}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
            transform: hasBgTransform
              ? `translate(${dx}px, ${dy}px) scale(${flipX * clip.transform.scale}, ${flipY * clip.transform.scale}) rotate(${clip.transform.rotation}deg)`
              : undefined,
            transformOrigin: 'center center',
          }}
        />
      </AbsoluteFill>
    );
  }

  const effects = [...clip.effects];
  const groups = effects.flatMap(({ name }) => {
    const known = motionName(name);
    return known ? [MOTIONS[known].group] : [];
  });
  if (!groups.includes('enter') && clip.props.noEnter !== true)
    effects.push({ name: 'popIn', params: {} });
  const breathing =
    clip.props.noAutoMotion === true
      ? undefined
      : defaultBreathing(clip.props.partType ?? (shape === 'bars' ? 'chart' : 'object'));
  if (breathing && !groups.includes('breathing')) effects.push({ name: breathing, params: {} });
  const motion = clipMotion({ ...clip, effects }, frame, delay);
  const placement = motionStyle(motion, width, height);
  const flipTransform = flipX !== 1 || flipY !== 1 ? ` scale(${flipX}, ${flipY})` : '';
  const style: CSSProperties = {
    ...placement,
    position: 'absolute',
    left: clip.transform.x * width - boxW / 2,
    top: clip.transform.y * height - boxH / 2,
    width: boxW,
    height: boxH,
    transform: `${placement.transform} rotate(${clip.transform.rotation}deg)${flipTransform}`,
    opacity: motion.opacity * clip.transform.opacity,
  };
  const maskAsset = project.assets.find(
    (candidate) =>
      candidate.id === clip.props.maskAssetRef && ['image', 'svg'].includes(candidate.type),
  );
  const mask =
    asset?.type === 'image' && clip.props.photoStyle !== 'pasted'
      ? clip.props.photoStyle === 'cutout' && maskAsset
        ? assetUrl(project, base, maskAsset.id)
        : asset.paperMask
          ? `data:image/png;base64,${asset.paperMask}`
          : null
      : null;
  const mode = src && asset?.type === 'image' ? (mask ? 'cutout' : 'pasted') : 'silhouette';
  const jitterScale = clip.props.editorLayer === true ? 0.22 : 1;
  return (
    <PaperLayer
      seed={paperSeed(clip.id)}
      material={paperMaterial(
        clip.props.paper ?? project.settings.paper,
        project.settings.customPapers,
      )}
      intensity={project.settings.paperIntensity}
      depth={depth + 1}
      frame={frame}
      mode={mode}
      mask={mask ?? undefined}
      progress={frame / Math.max(1, clip.duration - 1)}
      jitterScale={jitterScale}
      style={style}
    >
      {src ? (
        <>
          {mask && <Img src={mask} style={{ display: 'none' }} />}
          <Img
            src={src}
            style={{
              width: '100%',
              height: '100%',
              objectFit: mode === 'pasted' ? 'cover' : 'contain',
              display: 'block',
            }}
          />
        </>
      ) : (
        <svg viewBox="0 0 200 200" style={{ width: '100%', height: '100%', display: 'block' }}>
          {motion.value !== undefined ? (
            <text
              x="100"
              y="120"
              textAnchor="middle"
              fill={INK}
              fontFamily={FONT_FAMILY}
              fontSize="39"
              fontWeight="800"
            >
              {Math.round(motion.value)}
            </text>
          ) : shape === 'sun' ? (
            <g>
              <circle cx="100" cy="100" r="78" fill="#E0A800" />
              <circle cx="96" cy="96" r="78" fill={YELLOW} />
              <circle cx="96" cy="96" r="54" fill="#FFD84D" />
              <circle cx="96" cy="96" r="30" fill="#FFE68A" />
            </g>
          ) : shape === 'house' ? (
            <g>
              <rect x="40" y="92" width="124" height="88" rx="6" fill="#B9472B" />
              <rect x="36" y="88" width="124" height="88" rx="6" fill="#E07A4F" />
              <path d="M22 96 98 30l76 66z" fill="#8C2F1C" />
              <rect x="84" y="122" width="28" height="54" rx="4" fill={INK} />
              <rect x="50" y="106" width="24" height="22" rx="3" fill={YELLOW} />
              <rect x="124" y="106" width="24" height="22" rx="3" fill={YELLOW} />
            </g>
          ) : (
            <g>
              <g transform={`translate(0 180) scale(1 ${motion.chart}) translate(0 -180)`}>
                <rect x="30" y="110" width="36" height="70" rx="4" fill={INK} />
                <rect x="82" y="74" width="36" height="106" rx="4" fill={INK} />
                <rect x="134" y="34" width="36" height="146" rx="4" fill={YELLOW} />
              </g>
              <rect x="22" y="178" width="156" height="8" rx="4" fill={INK} />
            </g>
          )}
        </svg>
      )}
    </PaperLayer>
  );
}

function useProjectFont(font: string, fontUrl?: string) {
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [family, setFamily] = useState<string>();
  useEffect(() => {
    if (!fontUrl) return;
    let alive = true;
    const handle = delayRender('Loading imported font');
    void loadStyleFont(font, fontUrl).then(
      (value) => {
        if (alive) {
          setFamily(value);
          continueRender(handle);
        }
      },
      (error: unknown) => {
        if (alive) cancelRender(error instanceof Error ? error : new Error(String(error)));
      },
    );
    return () => {
      alive = false;
      continueRender(handle);
    };
  }, [fontUrl, font, delayRender, continueRender, cancelRender]);
  return family;
}

function ActiveSubtitle({
  cue,
  subtitle,
  frame,
  project,
  fontUrl,
}: {
  cue: SubtitleCue;
  subtitle: Subtitle;
  frame: number;
  project: Project;
  fontUrl?: string;
}) {
  const family = useProjectFont(subtitle.font, fontUrl);
  return (
    <SubtitleView
      cue={cue}
      subtitle={subtitle}
      frame={frame}
      format={project.settings.format}
      fps={project.timeline.fps}
      family={family}
    />
  );
}

function StyledTitle({
  clip,
  style,
  project,
  fontUrl,
  contentBottom,
}: {
  clip: Clip;
  style: TextStyle;
  project: Project;
  fontUrl?: string;
  contentBottom?: number;
}) {
  const frame = useCurrentFrame();
  clip = { ...clip, transform: poseAt(clip, frame) };
  const { width, height } = useVideoConfig();
  const family = useProjectFont(style.font, fontUrl);
  const effects = clip.effects.filter(({ name }) => {
    const known = motionName(name);
    return !known || (MOTIONS[known].group !== 'enter' && MOTIONS[known].group !== 'exit');
  });
  const enterParams = clip.props.editorLayer === true ? { frames: 10 } : {};
  const exitParams = clip.props.editorLayer === true ? { frames: 5 } : {};
  const motion = clipMotion(
    {
      ...clip,
      effects: [
        ...effects,
        { name: style.enter, params: enterParams },
        { name: style.exit, params: exitParams },
      ],
    },
    frame,
  );
  const safe = sceneSafeRect(project.settings.format, 'auto');
  if (contentBottom !== undefined) safe.h = Math.min(safe.h, contentBottom - safe.y);
  const titleHeight = Math.min(safe.h * 0.16, Math.min(width, height) * 0.145);
  const isEditorText = clip.props.editorLayer === true;
  const top = isEditorText
    ? Math.max(0, Math.min(height - titleHeight, clip.transform.y * height - titleHeight / 2))
    : Math.max(
        safe.y,
        Math.min(safe.y + safe.h - titleHeight, clip.transform.y * height - titleHeight / 2),
      );
  const title =
    motion.value === undefined ? String(clip.props.text ?? '') : String(Math.round(motion.value));
  const subtitle = String(clip.props.subtitle ?? '');
  const maxShiftX = Math.max(0, ((1 - Math.min(1, clip.transform.scale)) * safe.w) / 2);
  const shiftX = isEditorText
    ? (clip.transform.x - 0.5) * width
    : Math.max(-maxShiftX, Math.min(maxShiftX, (clip.transform.x - 0.5) * width));
  const effectiveStyle =
    typeof clip.props.color === 'string' && clip.props.color.startsWith('#')
      ? { ...style, color: clip.props.color }
      : style;
  return (
    <div
      style={{
        position: 'absolute',
        left: isEditorText ? 0 : safe.x,
        top: isEditorText ? 0 : safe.y,
        width: isEditorText ? width : safe.w,
        height: isEditorText ? height : safe.h,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: isEditorText ? (width - safe.w) / 2 : 0,
          top: isEditorText ? top : top - safe.y,
          translate: shiftX + 'px',
          scale: String(clip.transform.scale),
          rotate: clip.transform.rotation + 'deg',
          transformOrigin: 'center center',
          ...motionStyle(motion, width, height),
          opacity: motion.opacity * clip.transform.opacity,
        }}
      >
        <StyledText
          text={title}
          style={effectiveStyle}
          width={safe.w}
          height={titleHeight * (subtitle ? 0.72 : 1)}
          family={family}
        />
        {subtitle && (
          <StyledText
            text={subtitle}
            style={effectiveStyle}
            width={safe.w}
            height={titleHeight * 0.28}
            family={family}
          />
        )}
      </div>
    </div>
  );
}

/** Title on a slightly rotated paper label, with a subtitle strip. */
function PaperTitle({ clip, contentBottom }: { clip: Clip; contentBottom?: number }) {
  const frame = useCurrentFrame();
  clip = { ...clip, transform: poseAt(clip, frame) };
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height);
  const hasEntrance = clip.effects.some(({ name }) => {
    const known = motionName(name);
    return known && MOTIONS[known].group === 'enter';
  });
  const motion = clipMotion(
    {
      ...clip,
      effects: hasEntrance ? clip.effects : [{ name: 'fadeIn', params: {} }, ...clip.effects],
    },
    frame,
  );
  const text =
    motion.value === undefined ? String(clip.props.text ?? '') : Math.round(motion.value);
  const subtitle = String(clip.props.subtitle ?? '');
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: Math.min(
          clip.transform.y * height - unit * 0.09,
          (contentBottom ?? Infinity) - unit * 0.25,
        ),
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        translate: (clip.transform.x - 0.5) * width + 'px',
        scale: String(clip.transform.scale),
        rotate: clip.transform.rotation + 'deg',
        gap: unit * 0.02,
        fontFamily: FONT_FAMILY,
        ...motionStyle(motion, width, height),
        opacity: motion.opacity * clip.transform.opacity,
      }}
    >
      <div
        style={{
          padding: `${unit * 0.012}px ${unit * 0.04}px`,
          background: '#FFFDF6',
          color: INK,
          fontSize: unit * 0.085,
          fontWeight: 800,
          letterSpacing: '-0.02em',
          transform: 'rotate(-2deg)',
          boxShadow: `${unit * 0.008}px ${unit * 0.01}px 0 ${INK}`,
          whiteSpace: 'nowrap',
        }}
      >
        {text}
      </div>
      <div
        style={{
          padding: `${unit * 0.008}px ${unit * 0.03}px`,
          background: INK,
          color: '#FFFDF6',
          fontSize: unit * 0.034,
          fontWeight: 600,
          transform: 'rotate(1deg)',
          whiteSpace: 'nowrap',
        }}
      >
        {subtitle}
      </div>
    </div>
  );
}

function assetUrl(project: Project, base: string, ref: string | null): string | null {
  const asset = project.assets.find((a) => a.id === ref);
  return asset ? `${base}${asset.file.split('/').map(encodeURIComponent).join('/')}` : null;
}

function TemplateScene({
  scene,
  clip,
  project,
  assetBaseUrl,
  contentBottom,
}: {
  scene: SceneTemplate;
  clip: Clip;
  project: Project;
  assetBaseUrl: string;
  contentBottom?: number;
}) {
  const frame = useCurrentFrame() - clip.start;
  const { width, height } = useVideoConfig();
  const motion = clipMotion(
    {
      ...clip,
      effects: clip.effects.filter((effect) => {
        const name = motionName(effect.name);
        return name && MOTIONS[name].group !== 'transition';
      }),
    },
    frame,
  );
  const [mapAspect, setMapAspect] = useState(scene.mapAspect);
  const reference = sceneTemplateMediaRef(scene, clip.assetRef);
  const asset = project.assets.find(
    (candidate) =>
      candidate.id === reference && (candidate.type === 'image' || candidate.type === 'svg'),
  );
  const src = asset ? assetUrl(project, assetBaseUrl, asset.id) : null;
  return (
    <AbsoluteFill style={motionStyle(motion, width, height)}>
      <SceneTemplateView
        scene={scene.id === 'map' ? { ...scene, mapAspect } : scene}
        format={project.settings.format}
        locale={project.meta.language}
        contentBottom={contentBottom}
        paperIntensity={project.settings.paperIntensity}
        image={
          src ? (
            <Img
              src={src}
              alt={asset?.name || scene.title}
              style={{
                width: '100%',
                height: '100%',
                display: 'block',
                objectFit: scene.id === 'map' ? 'contain' : 'cover',
              }}
              onLoad={
                scene.id === 'map'
                  ? (event) => {
                      const { naturalWidth, naturalHeight } = event.currentTarget;
                      if (naturalWidth && naturalHeight) setMapAspect(naturalWidth / naturalHeight);
                    }
                  : undefined
              }
            />
          ) : undefined
        }
      />
    </AbsoluteFill>
  );
}

export function VoxVideo({ project, assetBaseUrl, brandLogo }: VoxVideoProps) {
  const tracks = project.timeline.tracks;
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const byKind = (kind: string) => tracks.filter((t) => t.kind === kind && !t.muted);
  const scenes = byKind('scenes')
    .flatMap((track) => track.clips.filter((clip) => !clip.hidden))
    .sort((a, b) => a.start - b.start);
  const activeScene = scenes.findLast(
    (clip) => clip.start <= frame && frame < clip.start + clip.duration,
  );
  const rawTemplate = activeScene?.props.template;
  const activeTemplate = useMemo(
    () => (rawTemplate === undefined ? undefined : sceneTemplateSchema.safeParse(rawTemplate).data),
    [rawTemplate],
  );
  const visuals = useMemo(
    () =>
      tracks
        .filter((t) => t.kind === 'visual' && !t.muted)
        .sort((a, b) => a.depth - b.depth)
        .flatMap((track) =>
          track.clips.filter((clip) => !clip.hidden).map((clip) => ({ clip, depth: track.depth })),
        ),
    [tracks],
  );
  const delays = useMemo(
    () =>
      entranceDelays(
        visuals.map(({ clip, depth }) => ({ ...clip, depth })),
        fps,
      ),
    [visuals, fps],
  );
  const active = (clip: Clip) => clip.start <= frame && frame < clip.start + clip.duration;
  const timedSubtitles = useMemo(() => projectSubtitleClips(project), [project]);
  const safe = sceneSafeRect(project.settings.format, 'auto');
  const captionTop = safe.y + safe.h - Math.min(width, height) * 0.15;
  const contentBottom = (target: Clip) =>
    timedSubtitles.some(({ clip, cues }) =>
      cues.some(
        ({ startMs, endMs }) =>
          clip.start + subtitleFrame(startMs, fps) < target.start + target.duration &&
          clip.start + subtitleFrame(endMs, fps) > target.start,
      ),
    )
      ? captionTop
      : undefined;
  const activeSubtitle = timedSubtitles.flatMap(({ clip, subtitle, cues }) => {
    const local = frame - clip.start;
    if (local < 0 || local >= clip.duration) return [];
    const cue = subtitleCueAt(cues, local, fps);
    return cue ? [{ clip, subtitle, cue, local }] : [];
  })[0];
  const staticScene = activeScene?.props.staticBackdrop === true;
  const hasExplicitCamera = (activeScene?.effects ?? []).some((e) => {
    const n = motionName(e.name);
    return n === 'cameraZoom' || n === 'cameraPan';
  });
  const hasExplicitParallax = (activeScene?.effects ?? []).some(
    (e) => motionName(e.name) === 'parallax',
  );
  const camera = hasExplicitCamera || !staticScene ? sceneCamera(activeScene, frame) : undefined;
  const background = staticScene ? undefined : sceneCamera(activeScene, frame, -1);
  if (background) background.scale = 1 + 2 * Math.abs(background.x);
  return (
    <AbsoluteFill style={{ backgroundColor: '#F6EBD0', overflow: 'hidden' }}>
      {activeScene && activeTemplate && (
        <TemplateScene
          key={activeScene.id}
          scene={activeTemplate}
          clip={activeScene}
          project={project}
          assetBaseUrl={assetBaseUrl}
          contentBottom={contentBottom(activeScene)}
        />
      )}
      {/* When staticBackdrop is enabled, render the paper/backdrop rock-solid OUTSIDE the camera rig! */}
      {!activeTemplate &&
        staticScene &&
        scenes.filter(active).map((clip) => (
          <Sequence key={clip.id} from={clip.start} durationInFrames={clip.duration} layout="none">
            <SceneBackground clip={clip} project={project} base={assetBaseUrl} />
          </Sequence>
        ))}
      {!activeTemplate &&
        staticScene &&
        visuals
          .filter(({ clip }) => active(clip) && clip.props.cover === true)
          .map(({ clip, depth }) => (
            <Sequence
              key={clip.id}
              from={clip.start}
              durationInFrames={clip.duration}
              layout="none"
            >
              <PaperShape
                clip={clip}
                depth={depth}
                delay={delays.get(clip.id) ?? 0}
                project={project}
                base={assetBaseUrl}
              />
            </Sequence>
          ))}
      {
        <AbsoluteFill style={camera ? motionStyle(camera, width, height) : undefined}>
          {!activeTemplate &&
            !staticScene &&
            scenes.filter(active).map((clip) => (
              <Sequence
                key={clip.id}
                from={clip.start}
                durationInFrames={clip.duration}
                layout="none"
              >
                <AbsoluteFill
                  style={background ? motionStyle(background, width, height) : undefined}
                >
                  <SceneBackground clip={clip} project={project} base={assetBaseUrl} />
                </AbsoluteFill>
              </Sequence>
            ))}
          {visuals
            .filter(
              ({ clip }) =>
                active(clip) &&
                (!activeTemplate || clip.props.editorLayer) &&
                !(!activeTemplate && staticScene && clip.props.cover === true),
            )
            .map(({ clip, depth }) => (
              <Sequence
                key={clip.id}
                from={clip.start}
                durationInFrames={clip.duration}
                layout="none"
              >
                <AbsoluteFill
                  style={
                    clip.props.cover === true ||
                    depth === 0 ||
                    (staticScene && !hasExplicitParallax)
                      ? undefined
                      : motionStyle(sceneCamera(activeScene, frame, depth), width, height)
                  }
                >
                  <PaperShape
                    clip={clip}
                    depth={depth}
                    delay={delays.get(clip.id) ?? 0}
                    project={project}
                    base={assetBaseUrl}
                  />
                </AbsoluteFill>
              </Sequence>
            ))}
          {byKind('text').flatMap((track) =>
            track.clips
              .filter(
                (clip) =>
                  active(clip) && !clip.hidden && (!activeTemplate || clip.props.editorLayer),
              )
              .map((clip) => (
                <Sequence
                  key={clip.id}
                  from={clip.start}
                  durationInFrames={clip.duration}
                  layout="none"
                >
                  {(() => {
                    const style = textStyleSchema.safeParse(clip.props.textStyle).data;
                    const fontAsset = project.assets.find(
                      (asset) => asset.id === clip.assetRef && asset.type === 'font',
                    );
                    return style ? (
                      <StyledTitle
                        clip={clip}
                        style={style}
                        project={project}
                        contentBottom={contentBottom(clip)}
                        fontUrl={
                          fontAsset
                            ? (assetUrl(project, assetBaseUrl, fontAsset.id) ?? undefined)
                            : undefined
                        }
                      />
                    ) : (
                      <PaperTitle clip={clip} contentBottom={contentBottom(clip)} />
                    );
                  })()}
                </Sequence>
              )),
          )}
        </AbsoluteFill>
      }
      {scenes
        .filter(
          (clip, i) =>
            i > 0 ||
            clip.effects.some(
              ({ name, startFrame }) =>
                startFrame !== undefined && MOTIONS[motionName(name)!]?.group === 'transition',
            ),
        )
        .map((clip) => (
          <Sequence key={clip.id} from={clip.start} durationInFrames={clip.duration} layout="none">
            <SceneTransition clip={clip} intensity={project.settings.paperIntensity} />
          </Sequence>
        ))}
      {activeSubtitle && (
        <ActiveSubtitle
          key={activeSubtitle.clip.id}
          project={project}
          cue={activeSubtitle.cue}
          subtitle={activeSubtitle.subtitle}
          frame={activeSubtitle.local}
          fontUrl={
            FONT_ID.test(activeSubtitle.subtitle.font)
              ? (assetUrl(project, assetBaseUrl, activeSubtitle.clip.assetRef) ?? undefined)
              : undefined
          }
        />
      )}
      {brandLogo && (
        <AbsoluteFill style={{ pointerEvents: 'none' }}>
          <Img
            src={brandLogo.src}
            style={{
              position: 'absolute',
              left: `${brandLogo.x * 100}%`,
              top: `${brandLogo.y * 100}%`,
              width: `${brandLogo.scale * 100}%`,
              height: 'auto',
              opacity: brandLogo.opacity,
              transform: 'translate(-50%, -50%)',
              display: 'block',
            }}
          />
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
}
