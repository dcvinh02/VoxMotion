import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { type TextStyle } from '../../core/textStyles';
import { SCENE_FONT, SCENE_LEADING, fitSceneText, measureSceneText } from './sceneTypography';
import { tornEdge } from './paperTexture';

const glyphs = new Intl.Segmenter('vi', { granularity: 'grapheme' });

export const fontFamilyFor = (font: string) =>
  font === 'jetbrains-mono' ? '"JetBrains Mono", "Be Vietnam Pro", monospace' : SCENE_FONT;

const faces = new Map<string, Promise<string>>();

export function loadStyleFont(id: string, source: string): Promise<string> {
  const existing = faces.get(id);
  if (existing) return existing;
  const name = `VoxFont-${id}`;
  const url = `url(${JSON.stringify(source)})`;
  const request = new FontFace(name, url, { weight: '100 900' })
    .load()
    .then((font) => {
      document.fonts.add(font);
      return `"${name}", ${SCENE_FONT}`;
    })
    .catch((error: unknown) => {
      faces.delete(id);
      throw error;
    });
  faces.set(id, request);
  return request;
}

export function StyledText({
  text,
  style,
  width,
  height,
  family = fontFamilyFor(style.font),
  maxSize = height * 0.62,
}: {
  text: string;
  style: TextStyle;
  width: number;
  height: number;
  family?: string;
  maxSize?: number;
}) {
  const [fontEpoch, setFontEpoch] = useState(0);
  useEffect(() => {
    const fonts = document.fonts;
    if (!fonts) return;
    const onLoaded = () => setFontEpoch((value) => value + 1);
    fonts.addEventListener('loadingdone', onLoaded);
    return () => fonts.removeEventListener('loadingdone', onLoaded);
  }, []);
  const fit = useMemo(
    () =>
      fitSceneText(text, width * 0.85, height * 0.74, maxSize, (line, px) =>
        measureSceneText(line, px, 800, family),
      ),
    [text, width, height, maxSize, family, fontEpoch],
  );
  const { surface, lettering, ink, paper } = style;
  const padded = surface !== 'plain' && surface !== 'outline';
  const w = Math.min(
    width,
    Math.max(
      width * 0.33,
      ...fit.lines.map(
        (line) => measureSceneText(line, fit.fontSize, 800, family) + fit.fontSize * 0.72,
      ),
    ),
  );
  const h = Math.min(height, (fit.lines.length * SCENE_LEADING + 0.52) * fit.fontSize);
  const backing: CSSProperties = {
    position: 'absolute',
    width: w,
    height: h,
    background: padded ? paper : undefined,
    borderRadius: surface === 'label' ? '0.28em' : undefined,
    clipPath: surface === 'torn' ? tornEdge(637, 6) : undefined,
    border: surface === 'stamp' ? '0.08em dashed currentColor' : undefined,
    boxSizing: 'border-box',
    backgroundImage:
      surface === 'newsprint'
        ? 'repeating-linear-gradient(0deg,transparent 0 3px,#3a2a1819 4px 5px)'
        : undefined,
    boxShadow: surface === 'label' || surface === 'tape' ? '0.10em 0.14em 0 #0003' : undefined,
    transform: surface === 'stamp' ? 'rotate(-3deg)' : undefined,
  };
  const printed: CSSProperties = {
    color: ink,
    zIndex: 1,
    WebkitTextStroke: surface === 'outline' ? `0.13em ${paper}` : undefined,
    paintOrder: 'stroke fill',
    textShadow: lettering === 'shadow' ? '0.075em 0.09em 0 #0004' : undefined,
    opacity: lettering === 'press' ? 0.9 : undefined,
  };
  return (
    <div
      data-styled-text=""
      data-truncated={fit.overflow || undefined}
      style={{
        position: 'relative',
        width,
        height,
        display: 'grid',
        placeItems: 'center',
        fontFamily: family,
        fontWeight: 800,
        fontSize: fit.fontSize,
        lineHeight: SCENE_LEADING,
        color: ink,
      }}
    >
      {padded && surface !== 'marker' && <span aria-hidden="true" style={backing} />}
      {surface === 'tape' && (
        <span
          aria-hidden="true"
          style={{
            ...backing,
            width: w * 0.35,
            height: fit.fontSize * 0.42,
            top: (height - h) / 2 - fit.fontSize * 0.21,
            transform: 'rotate(-8deg)',
            boxShadow: undefined,
            background: '#e8be6eb5',
            clipPath: tornEdge(864, 8),
          }}
        />
      )}
      <div style={printed}>
        {fit.lines.map((line, i) => (
          <div key={i} style={{ textAlign: 'center', whiteSpace: 'pre' }}>
            <span
              data-style-line=""
              style={
                surface === 'marker'
                  ? {
                      background: `linear-gradient(178deg, transparent 15%, ${paper} 16% 84%, transparent 85%)`,
                    }
                  : undefined
              }
            >
              {lettering === 'collage'
                ? Array.from(glyphs.segment(line), ({ segment }, j) =>
                    segment === ' ' ? (
                      segment
                    ) : (
                      <span
                        key={j}
                        style={{
                          display: 'inline-block',
                          transform: `translateY(${((j % 3) - 1) * 0.05}em) rotate(${((j % 5) - 2) * 3}deg)`,
                          background: j % 2 ? paper : '#fff5e2',
                        }}
                      >
                        {segment}
                      </span>
                    ),
                  )
                : line}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
