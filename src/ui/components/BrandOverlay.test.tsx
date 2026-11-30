import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { createDemoProject } from '../../core/project/demo';
import { addBrandBookends } from '../../core/brand';
import { expect, it } from 'vitest';
import { BrandOverlay } from './BrandOverlay';
import { brandCard, brandSchema, resolveBrand } from '../../core/brand';
import { applySettingsPatch, DEFAULT_SETTINGS, normalizeSettings } from '../../core/settings';

const first = brandSchema.parse({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Fixture One',
  contacts: [],
  callToAction: 'Explore the exhibit',
  color: '#587064',
  font: 'serif',
  watermark: { position: 'top-right', opacity: 0.4 },
  opening: 'Opening One',
  closing: 'Closing One',
});
const second = brandSchema.parse({
  ...first,
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Fixture Two',
  closing: 'Closing Two',
  watermark: { position: 'bottom-left', opacity: 0.8 },
});

it('stores profiles and resolves default, explicit project selection and no brand', () => {
  const brands = { profiles: [first, second], defaultId: first.id };
  const settings = normalizeSettings(
    JSON.parse(JSON.stringify(applySettingsPatch(DEFAULT_SETTINGS, { brands }))),
  );
  expect(settings.brands).toEqual(brands);
  expect(resolveBrand(settings.brands)).toEqual(first);
  expect(resolveBrand(settings.brands, second.id)).toEqual(second);
  expect(resolveBrand(settings.brands, 'none')).toBeUndefined();
});

it('renders the chosen outro and watermark at the requested position and opacity', () => {
  const brand = resolveBrand({ profiles: [first, second], defaultId: first.id }, second.id)!;
  const card = brandCard(249, 300, 30, brand);
  expect(card).toBe('closing');
  const html = renderToStaticMarkup(<BrandOverlay brand={brand} card={card} />);
  expect(html).toContain('Closing Two');
  expect(html).toContain('Fixture Two');
  expect(html).toContain('bottom:5%;left:5%;opacity:0.8');
  expect(html).not.toContain('Fixture One');
  expect(brandCard(0, 300, 30, brand)).toBe('opening');
  expect(brandCard(150, 300, 30, brand)).toBeUndefined();
});

it('ships brand source without seeded contact details', () => {
  expect(DEFAULT_SETTINGS.brands).toBeUndefined();
  for (const file of [
    new URL('../../core/brand.ts', import.meta.url),
    new URL('../app/brand/BrandPage.tsx', import.meta.url),
    new URL('./BrandOverlay.tsx', import.meta.url),
  ]) {
    const code = readFileSync(file, 'utf8');
    expect(code).not.toMatch(
      /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|(?:https?:\/\/|www\.)[\w.-]+|\b0\d{9,10}\b/i,
    );
  }
});

it('allocates independent opening and closing frames and leaves no-brand projects untouched', () => {
  const video = createDemoProject('16:9');
  expect(addBrandBookends(video)).toBe(video);
  const branded = addBrandBookends({ ...video, settings: { ...video.settings, brand: second } });
  const offset = video.timeline.fps * 3;
  expect(branded.timeline.durationInFrames).toBe(video.timeline.durationInFrames + offset * 2);
  for (const [index, track] of branded.timeline.tracks.entries()) {
    expect(track.clips.map((clip) => clip.start)).toEqual(
      video.timeline.tracks[index]?.clips.map((clip) => clip.start + offset),
    );
  }
});
