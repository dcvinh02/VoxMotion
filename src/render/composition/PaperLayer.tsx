import { useId, useMemo, type CSSProperties, type ReactNode } from 'react';
import { DEFAULT_PAPER_INTENSITY, paperMaterial, type PaperMaterial } from '../../core/paper';
import { paperRandom, paperSeed, paperTexture, TILE_SIZE, tornEdge } from './paperTexture';

type PaperLayerProps = {
  children?: ReactNode;
  seed: number;
  material?: PaperMaterial;
  intensity?: number;
  depth?: number;
  frame?: number;
  style?: CSSProperties;
  mode?: 'sheet' | 'silhouette' | 'pasted' | 'cutout';
  mask?: string;
  progress?: number;
  /** Scales stop-motion jitter (0 = rock-solid static background, 1 = default paper jitter). */
  jitterScale?: number;
};

export function PaperLayer({
  children,
  seed,
  material = paperMaterial('cream'),
  intensity = DEFAULT_PAPER_INTENSITY,
  depth = 1,
  frame = 0,
  style,
  mode = 'sheet',
  mask,
  progress = 0,
  jitterScale = 1,
}: PaperLayerProps) {
  const id = useId();
  const strength = intensity / 100;
  const cutout = mode === 'cutout' && Boolean(mask);
  const pasted = mode === 'pasted' || (mode === 'cutout' && !mask);
  const silhouette = mode === 'silhouette' || cutout;
  const tile = strength ? paperTexture(material, seed) : undefined;
  const edge = useMemo(
    () => (silhouette || !strength ? undefined : tornEdge(seed, strength * (pasted ? 4 : 1.6))),
    [seed, strength, pasted, silhouette],
  );
  const jitter = paperRandom(paperSeed(`${seed}:${Math.floor(frame / 3)}`));
  const tilt = pasted ? (jitterScale === 0 ? 0 : -2.2 * Math.max(0.45, jitterScale)) : 0;
  const lift = Math.min(12, Math.max(0, depth));
  const shadow = `drop-shadow(0 ${(2 + lift * 1.5) * strength}px ${(1 + lift) * strength}px rgba(40,25,5,${0.34 * strength}))`;
  const maskImage = cutout ? `url(${JSON.stringify(mask)})` : undefined;
  const jx = jitterScale > 0 ? (jitter() - 0.5) * strength * 4 * jitterScale : 0;
  const jy = jitterScale > 0 ? (jitter() - 0.5) * strength * 4 * jitterScale : 0;
  const jr = jitterScale > 0 ? (jitter() - 0.5) * strength * 1.5 * jitterScale : 0;

  return (
    <span
      style={{
        display: 'block',
        position: 'relative',
        ...style,
      }}
    >
      <span
        style={{
          display: 'block',
          position: 'relative',
          width: '100%',
          height: '100%',
          filter: strength && lift ? shadow : undefined,
          transform:
            jx || jy || tilt || jr
              ? `translate3d(${jx}px,${jy}px,0) rotate(${tilt + jr}deg)`
              : undefined,
        }}
      >
        {silhouette && strength > 0 && (
          <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
            <filter
              id={id}
              x="-12%"
              y="-12%"
              width="124%"
              height="124%"
              colorInterpolationFilters="sRGB"
            >
              <feTurbulence baseFrequency=".21" numOctaves="1" seed={seed % 65535} result="edge" />
              <feDisplacementMap
                in="SourceGraphic"
                in2="edge"
                scale={strength * 5}
                xChannelSelector="R"
                yChannelSelector="G"
                result="cut"
              />
              <feImage href={tile} x="0" y="0" width={TILE_SIZE} height={TILE_SIZE} result="tile" />
              <feTile in="tile" result="texture" />
              <feComposite in="texture" in2="cut" operator="in" result="grain" />
              <feComponentTransfer in="grain" result="softGrain">
                <feFuncA type="linear" slope={strength * (cutout ? 0.35 : 0.75)} />
              </feComponentTransfer>
              <feMorphology in="cut" operator="dilate" radius={strength * 3} result="border" />
              <feFlood floodColor="#fffdf6" result="white" />
              <feComposite in="white" in2="border" operator="in" result="outline" />
              <feMerge>
                <feMergeNode in="outline" />
                <feMergeNode in="cut" />
                <feMergeNode in="softGrain" />
              </feMerge>
            </filter>
          </svg>
        )}
        <span
          style={{
            display: 'block',
            position: 'relative',
            width: '100%',
            height: '100%',
            boxSizing: 'border-box',
            padding: pasted ? '5% 5% 9%' : undefined,
            backgroundColor: pasted ? '#fffdf6' : silhouette ? undefined : material.color,
            clipPath: edge,
            filter: silhouette && strength ? `url("#${id}")` : undefined,
          }}
        >
          {pasted || cutout ? (
            <span
              style={{
                display: 'block',
                width: '100%',
                height: '100%',
                overflow: 'hidden',
                maskImage,
                maskSize: 'contain',
                maskPosition: 'center',
                maskRepeat: 'no-repeat',
                maskMode: 'alpha',
              }}
            >
              <span
                style={{
                  display: 'block',
                  width: '100%',
                  height: '100%',
                  transform: pasted
                    ? `translate(${-progress * 1.5}%, ${progress}%) scale(${1.035 + progress * 0.045})`
                    : undefined,
                }}
              >
                {children}
              </span>
            </span>
          ) : (
            children
          )}
          {!silhouette && tile && (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                backgroundImage: `url("${tile}")`,
                opacity: strength,
                mixBlendMode: 'multiply',
                maskImage: pasted
                  ? 'linear-gradient(black,black),linear-gradient(black,black)'
                  : undefined,
                maskClip: pasted ? 'border-box,content-box' : undefined,
                maskComposite: pasted ? 'exclude' : undefined,
              }}
            />
          )}
        </span>
        {pasted && (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              width: '37%',
              height: '15%',
              left: '31%',
              top: '-6%',
              background: 'rgba(244,215,146,.72)',
              transform: 'rotate(7deg)',
              clipPath: tornEdge(seed ^ 23, 6),
              pointerEvents: 'none',
            }}
          />
        )}
      </span>
    </span>
  );
}
