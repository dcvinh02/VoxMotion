import type { CSSProperties } from 'react';
import {
  AbsoluteFill,
  Html5Audio,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { AUDIO_TRACKS, type Clip, type Project } from '../../core/project/schema';
import { FONT_FAMILY } from './fonts';
import type { VoxVideoProps } from '../compositionProps';

const INK = '#111111';
const YELLOW = '#F5C518';

/** Paper fibres made from SVG noise: no image files, same on every machine. */
function PaperTexture({ seed }: { seed: number }) {
  return (
    <svg
      width="100%"
      height="100%"
      style={{ position: 'absolute', inset: 0, mixBlendMode: 'multiply', opacity: 0.35 }}
    >
      <filter id={`paper-${seed}`}>
        <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves={3} seed={seed} />
        <feColorMatrix
          type="matrix"
          values="0 0 0 0 0.45  0 0 0 0 0.38  0 0 0 0 0.25  0 0 0 0.55 0"
        />
      </filter>
      <rect width="100%" height="100%" filter={`url(#paper-${seed})`} />
    </svg>
  );
}

function SceneBackground({ clip, index }: { clip: Clip; index: number }) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const color = typeof clip.props.color === 'string' ? clip.props.color : '#F6EBD0';
  // Paper wipe: a yellow sheet slides across at the start of every scene after the first.
  const wipe = index === 0 ? 1 : interpolate(frame, [0, 12], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ backgroundColor: color }}>
      <PaperTexture seed={index + 1} />
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at 50% 40%, transparent 55%, rgba(60,40,10,0.22) 100%)',
        }}
      />
      {index > 0 ? (
        <div
          style={{
            position: 'absolute',
            top: -height * 0.1,
            bottom: -height * 0.1,
            width: width * 1.3,
            left: interpolate(wipe, [0, 1], [-width * 0.1, width * 1.2]),
            background: YELLOW,
            transform: 'rotate(-4deg)',
            boxShadow: '0 0 40px rgba(0,0,0,0.25)',
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
}

/** Layered cut-paper shapes with soft drop shadows. */
function PaperShape({ clip }: { clip: Clip }) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const unit = Math.min(width, height);
  const size = unit * 0.42 * clip.transform.scale;
  const pop = spring({ frame, fps, config: { damping: 12, stiffness: 120 } });
  const breathe = 1 + Math.sin((frame / fps) * Math.PI) * 0.02;
  const shape = String(clip.props.shape ?? 'sun');
  const style: CSSProperties = {
    position: 'absolute',
    left: clip.transform.x * width - size / 2,
    top: clip.transform.y * height - size / 2,
    width: size,
    height: size,
    transform: `scale(${pop * breathe}) rotate(${clip.transform.rotation}deg)`,
    opacity: clip.transform.opacity,
    filter: 'drop-shadow(0 10px 8px rgba(40,25,5,0.3))',
  };
  return (
    <svg viewBox="0 0 200 200" style={style}>
      {shape === 'sun' ? (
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
          <rect x="30" y="110" width="36" height="70" rx="4" fill={INK} />
          <rect x="82" y="74" width="36" height="106" rx="4" fill={INK} />
          <rect x="134" y="34" width="36" height="146" rx="4" fill={YELLOW} />
          <rect x="22" y="178" width="156" height="8" rx="4" fill={INK} />
        </g>
      )}
    </svg>
  );
}

/** Title on a slightly rotated paper label, with a subtitle strip. */
function PaperTitle({ clip }: { clip: Clip }) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const unit = Math.min(width, height);
  const enter = spring({ frame, fps, config: { damping: 14 } });
  const text = String(clip.props.text ?? '');
  const subtitle = String(clip.props.subtitle ?? '');
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: clip.transform.y * height - unit * 0.09,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: unit * 0.02,
        fontFamily: FONT_FAMILY,
        transform: `translateY(${(1 - enter) * unit * 0.08}px)`,
        opacity: enter,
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

export function VoxVideo({ project, assetBaseUrl }: VoxVideoProps) {
  const tracks = project.timeline.tracks;
  const byKind = (kind: string) => tracks.filter((t) => t.kind === kind && !t.muted);
  return (
    <AbsoluteFill style={{ backgroundColor: '#F6EBD0' }}>
      {byKind('scenes').flatMap((track) =>
        track.clips
          .filter((c) => !c.hidden)
          .map((clip, index) => (
            <Sequence
              key={clip.id}
              from={clip.start}
              durationInFrames={clip.duration}
              layout="none"
            >
              <SceneBackground clip={clip} index={index} />
            </Sequence>
          )),
      )}
      {[...byKind('visual')]
        .sort((a, b) => a.depth - b.depth)
        .flatMap((track) =>
          track.clips
            .filter((c) => !c.hidden)
            .map((clip) => (
              <Sequence
                key={clip.id}
                from={clip.start}
                durationInFrames={clip.duration}
                layout="none"
              >
                <PaperShape clip={clip} />
              </Sequence>
            )),
        )}
      {byKind('text').flatMap((track) =>
        track.clips
          .filter((c) => !c.hidden)
          .map((clip) => (
            <Sequence
              key={clip.id}
              from={clip.start}
              durationInFrames={clip.duration}
              layout="none"
            >
              <PaperTitle clip={clip} />
            </Sequence>
          )),
      )}
      {tracks
        .filter((t) => AUDIO_TRACKS.includes(t.kind) && !t.muted)
        .flatMap((track) =>
          track.clips.map((clip) => {
            const src = assetUrl(project, assetBaseUrl, clip.assetRef);
            if (!src) return null;
            const volume =
              (typeof clip.props.volume === 'number' ? clip.props.volume : 1) * track.volume;
            return (
              <Sequence
                key={clip.id}
                from={clip.start}
                durationInFrames={clip.duration}
                layout="none"
              >
                <Html5Audio src={src} volume={volume} />
              </Sequence>
            );
          }),
        )}
    </AbsoluteFill>
  );
}
