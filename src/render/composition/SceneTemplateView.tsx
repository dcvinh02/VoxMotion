import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { VIDEO_FORMATS, type VideoFormat } from '../../core/project/formats';
import {
  inset,
  sceneRegions,
  splitSceneRect,
  type SceneRect,
  type SceneTemplate,
} from '../../core/project/sceneTemplates';
import { DEFAULT_PAPER_INTENSITY } from '../../core/paper';
import { PaperLayer } from './PaperLayer';
import { fitSceneText, measureSceneText, SCENE_FONT, SCENE_LEADING } from './sceneTypography';

const COLORS = ['#a54e37', '#657658', '#dfab35', '#526d81', '#835761', '#786b28'];
const INK = '#30271f';
const CREAM = '#fff8e7';

const box = ({ x, y, w, h }: SceneRect): CSSProperties => ({
  position: 'absolute',
  left: x,
  top: y,
  width: w,
  height: h,
});

function SceneText({
  rect,
  text,
  size,
  weight = 600,
  align = 'left',
  fontEpoch,
  color = INK,
}: {
  rect: SceneRect;
  text: string;
  size: number;
  weight?: 600 | 800;
  align?: 'left' | 'center';
  fontEpoch: number;
  color?: string;
}) {
  const layout = useMemo(
    () =>
      fitSceneText(text, rect.w, rect.h, size, (line, px) => measureSceneText(line, px, weight)),
    // Recheck browser metrics when the bundled font finishes loading.
    [text, rect.w, rect.h, size, weight, fontEpoch],
  );
  if (!text.trim()) return null;
  return (
    <div
      data-scene-slot="text"
      data-truncated={layout.overflow || undefined}
      style={{
        ...box(rect),
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        color,
        textAlign: align,
        fontSize: layout.fontSize,
        lineHeight: SCENE_LEADING,
        fontWeight: weight,
      }}
    >
      {layout.lines.map((line, index) => (
        <span key={index} data-scene-line="" style={{ whiteSpace: 'pre' }}>
          {line || '\u00a0'}
        </span>
      ))}
    </div>
  );
}

function grid(rect: SceneRect, count: number, columns: number, gap: number): SceneRect[] {
  if (!count) return [];
  const rows = Math.ceil(count / columns);
  const w = (rect.w - gap * (columns - 1)) / columns;
  const h = (rect.h - gap * (rows - 1)) / rows;
  return Array.from({ length: count }, (_, i) => ({
    x: rect.x + (i % columns) * (w + gap),
    y: rect.y + Math.floor(i / columns) * (h + gap),
    w,
    h,
  }));
}

function Chart({
  rect,
  kind,
  series,
}: {
  rect: SceneRect;
  kind: 'bar' | 'line' | 'pie';
  series: SceneTemplate['series'];
}) {
  const width = rect.w;
  const height = rect.h;
  const pad = Math.min(width, height) * 0.09;
  const plot = { x: pad, y: pad, w: width - 2 * pad, h: height - 2 * pad };
  const values = series.map(({ value }) => value);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const y = (value: number) => plot.y + (1 - (value - min) / (max - min || 1)) * plot.h;
  const band = plot.w / (series.length || 1);
  const x = (index: number) => plot.x + band * (index + 0.5);
  const radius = Math.min(width, height) * 0.37;
  const total = values.reduce((sum, value) => sum + Math.max(0, value), 0);
  let offset = 0;
  return (
    <svg
      data-scene-slot="graphic"
      aria-hidden="true"
      viewBox={`0 0 ${width} ${height}`}
      style={box(rect)}
    >
      {kind === 'pie' ? (
        <>
          <circle cx={width / 2} cy={height / 2} r={radius} fill="#e7d9bf" />
          {values.map((value, i) => {
            const share = total ? Math.max(0, value) / total : 0;
            const start = offset;
            offset += share;
            const center = [width / 2, height / 2] as const;
            const point = (turn: number) => [
              center[0] + radius * Math.sin(turn * 2 * Math.PI),
              center[1] - radius * Math.cos(turn * 2 * Math.PI),
            ];
            if (!share) return null;
            return share >= 1 ? (
              <circle key={i} cx={center[0]} cy={center[1]} r={radius} fill={COLORS[i]} />
            ) : (
              <path
                key={i}
                d={`M${center} L${point(start)} A${radius},${radius} 0 ${share > 0.5 ? 1 : 0} 1 ${point(offset)} Z`}
                fill={COLORS[i]}
              />
            );
          })}
        </>
      ) : (
        <>
          {[0, 1, 2, 3, 4].map((i) => (
            <line
              key={i}
              x1={pad}
              x2={width - pad}
              y1={pad + (plot.h * i) / 4}
              y2={pad + (plot.h * i) / 4}
              stroke="#dbcbb1"
              strokeWidth={2}
            />
          ))}
          <line x1={pad} x2={width - pad} y1={y(0)} y2={y(0)} stroke="#9f8b74" strokeWidth={3} />
          {kind === 'bar' ? (
            values.map((value, i) => (
              <rect
                key={i}
                x={x(i) - band * 0.29}
                y={Math.min(y(0), y(value))}
                width={band * 0.58}
                height={Math.abs(y(value) - y(0))}
                rx={Math.min(9, band * 0.12)}
                fill={COLORS[i]}
              />
            ))
          ) : (
            <>
              <polyline
                points={values.map((value, i) => `${x(i)},${y(value)}`).join(' ')}
                fill="none"
                stroke={COLORS[0]}
                strokeWidth={Math.max(4, pad * 0.16)}
                strokeLinejoin="round"
              />
              {values.map((value, i) => (
                <circle
                  key={i}
                  cx={x(i)}
                  cy={y(value)}
                  r={Math.max(4, pad * 0.16)}
                  fill={COLORS[i]}
                />
              ))}
            </>
          )}
        </>
      )}
    </svg>
  );
}

export function SceneTemplateView({
  scene,
  format,
  locale,
  image,
  contentBottom,
  showSafe = false,
  paperIntensity = DEFAULT_PAPER_INTENSITY,
  paperColor,
  palette,
}: {
  scene: SceneTemplate;
  format: VideoFormat;
  locale: 'vi' | 'en';
  image?: ReactNode;
  contentBottom?: number;
  showSafe?: boolean;
  paperIntensity?: number;
  paperColor?: string;
  palette?: string[];
}) {
  const { width, height } = VIDEO_FORMATS[format];
  const { safe, heading, content } = sceneRegions(
    format,
    scene.variant,
    scene.platform,
    contentBottom,
  );
  const colors = COLORS.map((color, index) => palette?.[index] ?? color);
  const unit = Math.min(width, height);
  const gap = unit * 0.019;
  const [fontEpoch, setFontEpoch] = useState(0);
  useEffect(() => {
    const fonts = document.fonts;
    if (!fonts) return;
    const loaded = () => setFontEpoch((current) => current + 1);
    fonts.addEventListener('loadingdone', loaded);
    return () => fonts.removeEventListener('loadingdone', loaded);
  }, []);

  const centered = scene.variant === 'feature';
  const text = (
    rect: SceneRect,
    value: string,
    size: number,
    weight: 600 | 800 = 600,
    align: 'left' | 'center' = 'left',
    color = INK,
  ) => (
    <SceneText
      rect={rect}
      text={value}
      size={unit * size}
      weight={weight}
      align={align}
      fontEpoch={fontEpoch}
      color={color}
    />
  );
  const surface = (rect: SceneRect, hue = CREAM) => (
    <div aria-hidden="true" style={{ ...box(rect), background: hue, borderRadius: gap * 0.6 }} />
  );
  const [title, subtitle] = scene.subtitle
    ? splitSceneRect(heading, false, 0.66, gap * 0.45)
    : [heading, null];

  let body: ReactNode;
  switch (scene.id) {
    case 'bar':
    case 'line':
    case 'pie': {
      const [plot, legend] = scene.series.length
        ? splitSceneRect(content, false, 0.72, gap)
        : [content, null];
      const columns =
        legend && legend.w > unit * 0.65
          ? Math.min(3, scene.series.length)
          : Math.min(2, scene.series.length);
      const numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
      body = (
        <>
          {surface(plot)}
          <Chart rect={plot} kind={scene.id} series={scene.series} />
          {legend &&
            grid(legend, scene.series.length, columns, gap * 0.5).map((rect, index) => {
              const entry = scene.series[index]!;
              const marker = Math.min(rect.h, gap) * 0.48;
              return (
                <div key={index}>
                  <div
                    style={{
                      ...box({
                        x: rect.x,
                        y: rect.y + (rect.h - marker) / 2,
                        w: marker,
                        h: marker,
                      }),
                      background: colors[index],
                      borderRadius: '50%',
                    }}
                  />
                  {text(
                    { ...rect, x: rect.x + marker * 1.6, w: rect.w - marker * 1.6 },
                    `${entry.label} · ${numbers.format(entry.value)}`,
                    0.031,
                  )}
                </div>
              );
            })}
        </>
      );
      break;
    }
    case 'timeline': {
      const horizontal = content.w > content.h * 2;
      const items = grid(
        content,
        scene.items.length,
        horizontal ? Math.max(1, scene.items.length) : 1,
        gap * 0.58,
      );
      const axis = horizontal
        ? { x: content.x, y: content.y + gap * 0.7, w: content.w, h: gap * 0.12 }
        : { x: content.x + gap * 0.7, y: content.y, w: gap * 0.12, h: content.h };
      body = (
        <>
          {items.length > 0 && (
            <div aria-hidden="true" style={{ ...box(axis), background: '#b39a72' }} />
          )}
          {items.map((rect, index) => {
            const lane = gap * 1.65;
            const panel = horizontal
              ? { ...rect, y: rect.y + lane, h: rect.h - lane }
              : { ...rect, x: rect.x + lane, w: rect.w - lane };
            const dot = gap * 0.51;
            const marker = {
              x: horizontal ? rect.x + rect.w / 2 - dot / 2 : axis.x + (axis.w - dot) / 2,
              y: horizontal ? axis.y + (axis.h - dot) / 2 : rect.y + rect.h / 2 - dot / 2,
              w: dot,
              h: dot,
            };
            const inner = inset(
              panel,
              Math.min(gap * 0.6, panel.w * 0.07),
              Math.min(gap * 0.65, panel.h * 0.1),
            );
            const entry = scene.items[index]!;
            const [label, detail] =
              entry.text && entry.label
                ? splitSceneRect(inner, false, 0.38, gap * 0.15)
                : [inner, null];
            return (
              <div key={index}>
                <div
                  aria-hidden="true"
                  style={{ ...box(marker), background: colors[index], borderRadius: '50%' }}
                />
                {surface(panel)}
                {text(label, entry.label || entry.text, 0.047, 800, 'left', colors[index])}
                {detail && text(detail, entry.text, 0.038)}
              </div>
            );
          })}
        </>
      );
      break;
    }
    case 'compare':
    case 'list':
    case 'steps': {
      const items = scene.id === 'compare' ? scene.items.slice(0, 2) : scene.items;
      const columns =
        items.length > 1 && content.w > content.h * (scene.id === 'compare' ? 0.75 : 1.09) ? 2 : 1;
      const markerStyle = scene.id === 'steps';
      body = grid(content, items.length, columns, gap * 0.65).map((rect, index) => {
        const inner = inset(
          rect,
          Math.min(gap * 0.65, rect.w * 0.06),
          Math.min(gap * 0.35, rect.h * 0.1),
        );
        const [marker, details] = markerStyle
          ? splitSceneRect(inner, true, 0.18, gap * 0.4)
          : [null, inner];
        const [label, detail] =
          items[index]!.text && items[index]!.label
            ? splitSceneRect(details, false, 0.38, gap * 0.15)
            : [details, null];
        return (
          <div key={index}>
            {surface(rect, scene.id === 'compare' && index ? '#e0e7d7' : CREAM)}
            {marker &&
              text(marker, String(index + 1).padStart(2, '0'), 0.053, 800, 'center', colors[index])}
            {text(label, items[index]!.label || items[index]!.text, 0.052, 800)}
            {detail && text(detail, items[index]!.text, 0.039)}
          </div>
        );
      });
      break;
    }
    case 'map': {
      const available = inset(content, gap * 0.7);
      const w = Math.min(available.w, available.h * scene.mapAspect);
      const h = w / scene.mapAspect;
      const plane = {
        x: available.x + (available.w - w) / 2,
        y: available.y + (available.h - h) / 2,
        w,
        h,
      };
      const pinSize = Math.min(gap * 1.5, h * 0.09);
      body = (
        <>
          {surface(content)}
          <div
            data-scene-slot="graphic"
            style={{
              ...box(plane),
              overflow: 'hidden',
              backgroundColor: '#e5e8d7',
              backgroundImage:
                'linear-gradient(#c6ccb7 1px,transparent 1px),linear-gradient(90deg,#c6ccb7 1px,transparent 1px)',
              backgroundSize: `${gap * 2}px ${gap * 2}px`,
            }}
          >
            {image}
            {scene.pins.map(({ x, y }, index) => (
              <div
                key={index}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: `${x * 100}%`,
                  top: `${y * 100}%`,
                  width: pinSize,
                  height: pinSize,
                  transform: 'translate(-50%,-90%) rotate(-45deg)',
                  borderRadius: '50% 50% 50% 0',
                  background: colors[0],
                  border: `${pinSize * 0.12}px solid ${CREAM}`,
                  boxSizing: 'border-box',
                }}
              />
            ))}
          </div>
        </>
      );
      break;
    }
    case 'photo': {
      const frame = inset(content, gap);
      body = (
        <>
          {surface(content)}
          <div
            data-scene-slot="graphic"
            style={{
              ...box(frame),
              overflow: 'hidden',
              background: '#d9e2d2',
              borderRadius: gap * 0.25,
            }}
          >
            {image && (
              <PaperLayer
                mode="pasted"
                seed={904}
                intensity={paperIntensity}
                style={{ width: '100%', height: '100%' }}
              >
                {image}
              </PaperLayer>
            )}
          </div>
        </>
      );
      break;
    }
    case 'quote': {
      const inner = inset(content, gap * 1.4, gap);
      const [quote, credit] = splitSceneRect(inner, false, 0.78, gap * 0.45);
      body = (
        <>
          {surface(content, '#efe1c4')}
          {text(
            quote,
            scene.value ? `“${scene.value}”` : '',
            0.092,
            800,
            centered ? 'center' : 'left',
          )}
          {text(credit, scene.items[0]?.label ?? '', 0.045, 600, centered ? 'center' : 'left')}
        </>
      );
      break;
    }
    default: {
      const isNumber = scene.id === 'number';
      const dark = scene.id === 'closing';
      const hue = dark
        ? '#465742'
        : scene.id === 'chapter'
          ? '#dfe5d5'
          : scene.id === 'hook'
            ? '#f3d180'
            : CREAM;
      const inner = inset(content, gap * 1.3);
      const [value, detail] = scene.items[0]?.text
        ? splitSceneRect(inner, false, 0.76, gap * 0.5)
        : [inner, null];
      body = (
        <>
          {surface(content, hue)}
          {scene.id === 'hook' && (
            <div
              aria-hidden="true"
              style={{
                ...box(content),
                borderRadius: gap * 0.6,
                background:
                  'repeating-conic-gradient(from 12deg at 50% 54%, #b65b2820 0deg 12deg, transparent 12deg 25deg)',
              }}
            />
          )}
          {text(
            value,
            scene.value,
            isNumber ? 0.19 : scene.id === 'chapter' ? 0.16 : 0.12,
            800,
            'center',
            dark ? CREAM : INK,
          )}
          {detail && text(detail, scene.items[0]!.text, 0.047, 600, 'center', dark ? CREAM : INK)}
        </>
      );
    }
  }
  return (
    <div
      lang={locale}
      data-scene-canvas=""
      data-scene-safe={JSON.stringify(safe)}
      style={{
        position: 'relative',
        width,
        height,
        overflow: 'hidden',
        fontFamily: SCENE_FONT,
        background: paperColor ?? '#f1e6cf',
        color: INK,
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse at 80% 16%, #fff9e790, transparent 65%), repeating-linear-gradient(114deg, transparent 0 11px, #9e7e4d0a 12px 13px)',
        }}
      />
      {text(
        title,
        scene.title,
        scene.id === 'hook' ? 0.125 : 0.095,
        800,
        centered ? 'center' : 'left',
      )}
      {subtitle && text(subtitle, scene.subtitle, 0.048, 600, centered ? 'center' : 'left')}
      {body}
      {showSafe && (
        <div
          aria-hidden="true"
          style={{ ...box(safe), outline: '2px dashed #6c624f99', pointerEvents: 'none' }}
        />
      )}
    </div>
  );
}
