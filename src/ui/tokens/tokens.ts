/**
 * VoxMotion design tokens — the single source of truth for the look of the app.
 * CSS variables are generated from this file (see css.ts); components only use the variables.
 */
import type { ResolvedTheme } from '@core/settings';

export const brand = {
  yellow: '#F5C518',
  black: '#111111',
} as const;

export interface ColorTokens {
  /** App canvas behind everything. */
  bg: string;
  /** Cards, panels. */
  surface: string;
  /** Menus, dialogs, tooltips: things floating above surfaces. */
  surfaceRaised: string;
  /** Inputs, wells, inactive tracks, the sidebar. */
  surfaceSunken: string;
  /** Hover tint for neutral elements. */
  surfaceHover: string;
  /** Thin decorative borders. */
  border: string;
  /** Borders that identify a control (inputs, switch outline): >= 3:1 against surfaces. */
  borderStrong: string;
  text: string;
  textMuted: string;
  /** Brand fill for primary actions. */
  accent: string;
  accentHover: string;
  /** Text and icons placed on accent. */
  onAccent: string;
  /** Accent colored text and links on normal surfaces. */
  accentText: string;
  /** Selected/on state of switches, sliders, tabs: >= 3:1 against surfaces. */
  controlActive: string;
  /** Thumb drawn on top of controlActive. */
  controlThumb: string;
  focusRing: string;
  danger: string;
  dangerHover: string;
  onDanger: string;
  dangerText: string;
  successText: string;
  warningText: string;
  /** Neutral information (notices, tips). */
  infoText: string;
  /** Single-series chart marks (validated for both themes with the dataviz checks). */
  chartSeries: string;
  tooltipBg: string;
  tooltipText: string;
  /** Dimmed layer behind dialogs. */
  overlay: string;
  /** Text selection background. */
  selection: string;
  /** Soft brand glow around primary actions and the playhead. */
  glow: string;
  /** Faint brand light washed over the canvas. */
  canvasGlow: string;
  /** Tint behind the active item in lists and navigation. */
  accentSoft: string;
  /** Thin light line on the top edge of panels (paper edge). */
  edgeHighlight: string;
}

export const colors: Record<ResolvedTheme, ColorTokens> = {
  light: {
    bg: '#F3F0E8',
    surface: '#FFFFFF',
    surfaceRaised: '#FFFFFF',
    surfaceSunken: '#ECE8DE',
    surfaceHover: '#F1EDE3',
    border: '#E2DDD0',
    borderStrong: '#857F72',
    text: brand.black,
    textMuted: '#5B574E',
    accent: brand.yellow,
    accentHover: '#E8B800',
    onAccent: brand.black,
    accentText: '#7A5A00',
    controlActive: brand.black,
    controlThumb: '#FFFFFF',
    focusRing: brand.black,
    danger: '#C4321F',
    dangerHover: '#A32816',
    onDanger: '#FFFFFF',
    dangerText: '#B42318',
    successText: '#067647',
    warningText: '#8A4B00',
    infoText: '#1F5BA8',
    chartSeries: '#94690A',
    tooltipBg: brand.black,
    tooltipText: '#F4F2EE',
    overlay: 'rgba(17, 17, 17, 0.5)',
    selection: 'rgba(245, 197, 24, 0.45)',
    glow: 'rgba(245, 197, 24, 0.4)',
    canvasGlow: 'rgba(245, 197, 24, 0.16)',
    accentSoft: 'rgba(245, 197, 24, 0.18)',
    edgeHighlight: 'rgba(255, 255, 255, 0.9)',
  },
  dark: {
    bg: '#0B0B0D',
    surface: '#141417',
    surfaceRaised: '#1C1C21',
    surfaceSunken: '#0F0F12',
    surfaceHover: '#212127',
    border: '#26262C',
    borderStrong: '#71717B',
    text: '#F4F2EE',
    textMuted: '#A3A1A8',
    accent: brand.yellow,
    accentHover: '#FFD43B',
    onAccent: brand.black,
    accentText: brand.yellow,
    controlActive: brand.yellow,
    controlThumb: brand.black,
    focusRing: brand.yellow,
    danger: '#FF6B5E',
    dangerHover: '#FF8A80',
    onDanger: brand.black,
    dangerText: '#FF8A80',
    successText: '#6EE7A8',
    warningText: '#FFC857',
    infoText: '#8EBBFF',
    chartSeries: '#B8890F',
    tooltipBg: '#F4F2EE',
    tooltipText: brand.black,
    overlay: 'rgba(4, 4, 6, 0.72)',
    selection: 'rgba(245, 197, 24, 0.32)',
    glow: 'rgba(245, 197, 24, 0.35)',
    canvasGlow: 'rgba(245, 197, 24, 0.08)',
    accentSoft: 'rgba(245, 197, 24, 0.12)',
    edgeHighlight: 'rgba(255, 255, 255, 0.06)',
  },
};

/** Soft, multi-layer shadows. */
export const shadows: Record<ResolvedTheme, { sm: string; md: string; lg: string }> = {
  light: {
    sm: '0 1px 2px rgba(40, 32, 10, 0.06), 0 2px 6px rgba(40, 32, 10, 0.05)',
    md: '0 1px 2px rgba(40, 32, 10, 0.05), 0 6px 16px rgba(40, 32, 10, 0.07), 0 18px 40px rgba(40, 32, 10, 0.07)',
    lg: '0 2px 6px rgba(40, 32, 10, 0.06), 0 16px 36px rgba(40, 32, 10, 0.12), 0 40px 80px rgba(40, 32, 10, 0.14)',
  },
  dark: {
    sm: '0 1px 2px rgba(0, 0, 0, 0.5), 0 2px 6px rgba(0, 0, 0, 0.35)',
    md: '0 1px 2px rgba(0, 0, 0, 0.5), 0 8px 20px rgba(0, 0, 0, 0.45), 0 20px 48px rgba(0, 0, 0, 0.4)',
    lg: '0 2px 6px rgba(0, 0, 0, 0.55), 0 18px 40px rgba(0, 0, 0, 0.55), 0 48px 96px rgba(0, 0, 0, 0.6)',
  },
};

/** Corner radius in px. The design uses 12–16px; `pill` is for fully rounded shapes. */
export const radius = { md: 12, lg: 16, pill: 999 } as const;

/** Spacing scale in px (4px grid). */
export const space = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

export const font = {
  /** Be Vietnam Pro is bundled (SIL OFL) and drawn for Vietnamese diacritics. */
  family:
    '"Be Vietnam Pro", "Segoe UI Variable Text", "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif',
  /** Timecodes, durations and other numbers that should line up. */
  familyMono: '"JetBrains Mono", ui-monospace, "SF Mono", "Cascadia Mono", Consolas, monospace',
  /** Font sizes in px. */
  size: { xs: 12, sm: 13, md: 14, lg: 16, xl: 20, '2xl': 28, '3xl': 36, display: 52 },
  weight: { regular: 400, medium: 500, semibold: 600, bold: 700, heavy: 800 },
  lineHeight: { tight: 1.15, snug: 1.3, normal: 1.55 },
  tracking: { tight: '-0.025em', snug: '-0.012em', wide: '0.08em' },
} as const;

/** Motion durations in ms (150–250ms) and easing curves. */
export const motion = {
  duration: { fast: 150, base: 200, slow: 250 },
  easing: {
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    emphasized: 'cubic-bezier(0.3, 0, 0, 1.15)',
    exit: 'cubic-bezier(0.4, 0, 1, 1)',
  },
} as const;

export const zIndex = {
  sticky: 10,
  dropdown: 100,
  overlay: 200,
  dialog: 210,
  tooltip: 300,
} as const;

export const layout = { sidebarWidth: 252, contentMaxWidth: 1240, controlHeight: 40 } as const;
