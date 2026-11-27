import { useId } from 'react';
import './PaperScene.css';

export interface PaperSceneProps {
  /** How the 16:9 scene fills other frame shapes. */
  fit?: 'meet' | 'slice';
  /** Gentle "breathing" motion of the paper layers. */
  animated?: boolean;
  /** Frame shape (width / height). The scene is cropped around `focusX` to fit it. */
  aspect?: number;
  /** Horizontal point (0–640) kept in view when cropping. */
  focusX?: number;
  className?: string;
}

const W = 640;
const H = 360;

function viewBoxFor(aspect: number | undefined, focusX: number): string {
  if (!aspect || aspect >= W / H) return `0 0 ${W} ${H}`;
  const width = H * aspect;
  const x = Math.min(Math.max(focusX - width / 2, 0), W - width);
  return `${x.toFixed(1)} 0 ${width.toFixed(1)} ${H}`;
}

/**
 * A small paper cut-out landscape (sky, sun, hills, house, tree, growing bars).
 * Decorative only: colors are illustration colors, not theme tokens.
 */
export function PaperScene({
  fit = 'slice',
  animated = true,
  aspect,
  focusX = 420,
  className,
}: PaperSceneProps) {
  const id = useId().replace(/:/g, '');
  const paper = `vm-paper-${id}`;
  const sky = `vm-sky-${id}`;
  return (
    <svg
      viewBox={viewBoxFor(aspect, focusX)}
      preserveAspectRatio={`xMidYMax ${fit}`}
      className={['vm-scene', animated ? 'vm-scene--animated' : '', className ?? ''].join(' ')}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <filter id={paper} x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#2A1D05" floodOpacity="0.28" />
        </filter>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F6EBD0" />
          <stop offset="1" stopColor="#F1DDB0" />
        </linearGradient>
      </defs>

      <rect width="640" height="360" fill={`url(#${sky})`} />

      <g className="vm-scene__sun" filter={`url(#${paper})`}>
        <circle cx="468" cy="112" r="58" fill="#F5C518" />
        <circle cx="468" cy="112" r="40" fill="#FFD84D" />
        <circle cx="468" cy="112" r="22" fill="#FFE68A" />
      </g>

      <g className="vm-scene__cloud vm-scene__cloud--a" filter={`url(#${paper})`}>
        <path
          d="M96 98c0-14 12-24 26-22 5-12 18-18 31-14 9 3 15 10 17 18 12 0 22 8 22 18H96z"
          fill="#FFFDF6"
        />
      </g>
      <g className="vm-scene__cloud vm-scene__cloud--b" filter={`url(#${paper})`}>
        <path
          d="M300 64c0-10 9-17 19-15 4-9 13-13 22-10 7 2 11 7 12 13 9 0 16 6 16 12h-69z"
          fill="#FFFDF6"
        />
      </g>

      <g filter={`url(#${paper})`}>
        <path d="M0 250 120 150l90 70 110-110 140 120 80-60 100 90v60H0z" fill="#2F6F73" />
      </g>
      <g filter={`url(#${paper})`}>
        <path d="M0 272c70-38 140-50 220-26s150 26 230-4 140-26 190 0v118H0z" fill="#4E9C81" />
      </g>

      <g className="vm-scene__tree" filter={`url(#${paper})`}>
        <rect x="531" y="226" width="12" height="50" rx="3" fill="#7A4B2A" />
        <circle cx="537" cy="214" r="30" fill="#2F6F73" />
        <circle cx="522" cy="226" r="18" fill="#3E8A7E" />
        <circle cx="553" cy="222" r="20" fill="#3E8A7E" />
      </g>

      <g className="vm-scene__house" filter={`url(#${paper})`}>
        <rect x="372" y="222" width="104" height="72" rx="4" fill="#E07A4F" />
        <path d="M360 228 424 182l64 46z" fill="#B9472B" />
        <rect x="412" y="252" width="24" height="42" rx="3" fill="#2B2B2B" />
        <rect x="384" y="240" width="20" height="18" rx="3" fill="#F5C518" />
        <rect x="446" y="240" width="20" height="18" rx="3" fill="#F5C518" />
      </g>

      <g filter={`url(#${paper})`}>
        <path d="M0 300c90-18 200-22 320-8s230 10 320-6v74H0z" fill="#E9B44C" />
      </g>

      <g className="vm-scene__bars" filter={`url(#${paper})`}>
        <rect
          className="vm-scene__bar"
          x="70"
          y="246"
          width="34"
          height="74"
          rx="4"
          fill="#111111"
        />
        <rect
          className="vm-scene__bar"
          x="114"
          y="214"
          width="34"
          height="106"
          rx="4"
          fill="#111111"
        />
        <rect
          className="vm-scene__bar"
          x="158"
          y="176"
          width="34"
          height="144"
          rx="4"
          fill="#F5C518"
        />
        <rect x="64" y="318" width="136" height="6" rx="3" fill="#111111" />
      </g>
    </svg>
  );
}
