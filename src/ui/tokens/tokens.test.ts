import { describe, expect, it } from 'vitest';
import { WCAG_AA, contrastRatio } from './contrast';
import { cssVar, tokensToCss } from './css';
import { brand, colors, motion, radius, type ColorTokens } from './tokens';

type Pair = [foreground: keyof ColorTokens, background: keyof ColorTokens, min: number];

const SURFACES: (keyof ColorTokens)[] = [
  'bg',
  'surface',
  'surfaceRaised',
  'surfaceSunken',
  'surfaceHover',
];

/** Every foreground/background combination the components actually use. */
const PAIRS: Pair[] = [
  ...SURFACES.flatMap((bg): Pair[] => [
    ['text', bg, WCAG_AA.text],
    ['textMuted', bg, WCAG_AA.text],
    ['accentText', bg, WCAG_AA.text],
    ['dangerText', bg, WCAG_AA.text],
    ['successText', bg, WCAG_AA.text],
    ['warningText', bg, WCAG_AA.text],
    ['infoText', bg, WCAG_AA.text],
    ['chartSeries', bg, WCAG_AA.ui],
    ['borderStrong', bg, WCAG_AA.ui],
    ['controlActive', bg, WCAG_AA.ui],
    ['focusRing', bg, WCAG_AA.ui],
  ]),
  ['onAccent', 'accent', WCAG_AA.text],
  ['onAccent', 'accentHover', WCAG_AA.text],
  ['onDanger', 'danger', WCAG_AA.text],
  ['onDanger', 'dangerHover', WCAG_AA.text],
  ['controlThumb', 'controlActive', WCAG_AA.ui],
  ['tooltipText', 'tooltipBg', WCAG_AA.text],
];

describe.each(['light', 'dark'] as const)('%s theme color contrast (WCAG AA)', (theme) => {
  it.each(PAIRS)('%s on %s ≥ %d:1', (fg, bg, min) => {
    const ratio = contrastRatio(colors[theme][fg], colors[theme][bg]);
    expect(ratio, `${theme}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(min);
  });
});

describe('contrastRatio', () => {
  it('matches known WCAG values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });
});

describe('design tokens', () => {
  it('uses the brand yellow and black', () => {
    expect(brand).toEqual({ yellow: '#F5C518', black: '#111111' });
    expect(colors.light.accent).toBe(brand.yellow);
    expect(colors.dark.accent).toBe(brand.yellow);
  });

  it('light and dark define the same color names', () => {
    expect(Object.keys(colors.dark).sort()).toEqual(Object.keys(colors.light).sort());
  });

  it('keeps corner radius between 12 and 16px', () => {
    const { pill, ...rest } = radius;
    expect(pill).toBeGreaterThan(100);
    for (const value of Object.values(rest)) {
      expect(value).toBeGreaterThanOrEqual(12);
      expect(value).toBeLessThanOrEqual(16);
    }
  });

  it('keeps motion between 150 and 250ms', () => {
    for (const value of Object.values(motion.duration)) {
      expect(value).toBeGreaterThanOrEqual(150);
      expect(value).toBeLessThanOrEqual(250);
    }
  });

  it('generates a CSS variable for every color in both themes', () => {
    const css = tokensToCss();
    for (const name of Object.keys(colors.light)) {
      const occurrences = css.split(`${cssVar.color(name)}:`).length - 1;
      expect(occurrences, name).toBe(2);
    }
    expect(css).toContain('[data-theme="dark"]');
    expect(css).toContain('prefers-reduced-motion');
  });
});
