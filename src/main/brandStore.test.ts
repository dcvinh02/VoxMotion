import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearBrandIntro,
  clearBrandLogo,
  readBrandSettings,
  resolveRenderBrand,
  saveBrandIntroFile,
  saveBrandLogoPng,
  updateBrandSettings,
} from './brandStore';

function makePng(w = 64, h = 64, r = 240, g = 60, b = 40): Buffer {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) {
    png.data[i * 4] = r;
    png.data[i * 4 + 1] = g;
    png.data[i * 4 + 2] = b;
    png.data[i * 4 + 3] = 255;
  }
  return PNG.sync.write(png);
}

describe('brandStore', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'vox-brand-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('starts disabled with no render config and stores logo + position + toggle cleanly', () => {
    const initial = readBrandSettings(dir);
    expect(initial.logo.enabled).toBe(false);
    expect(initial.intro.enabled).toBe(false);
    expect(resolveRenderBrand(dir)).toBeUndefined();

    const saved = saveBrandLogoPng(dir, makePng(120, 60), 'MyLogo.png', { width: 120, height: 60 });
    expect(saved.logo.enabled).toBe(true);
    expect(saved.logo.name).toBe('MyLogo.png');
    expect(saved.logo.width).toBe(120);

    const moved = updateBrandSettings(dir, {
      logo: { x: 0.15, y: 0.85, scale: 0.22, opacity: 0.75 },
    });
    expect(moved.logo).toMatchObject({
      x: 0.15,
      y: 0.85,
      scale: 0.22,
      opacity: 0.75,
      enabled: true,
    });

    const resolved = resolveRenderBrand(dir);
    expect(resolved?.logo?.x).toBe(0.15);
    expect(resolved?.logo?.scale).toBe(0.22);

    updateBrandSettings(dir, { logo: { enabled: false } });
    expect(resolveRenderBrand(dir)).toBeUndefined();

    const cleared = clearBrandLogo(dir);
    expect(cleared.logo.file).toBeNull();
    expect(cleared.logo.enabled).toBe(false);
  });

  it('stores image intro with custom duration and clears cleanly', async () => {
    const src = join(dir, 'opening.png');
    writeFileSync(src, makePng(320, 180, 20, 90, 210));
    const saved = await saveBrandIntroFile(dir, src);
    expect(saved.intro.enabled).toBe(true);
    expect(saved.intro.kind).toBe('image');
    expect(saved.intro.durationSeconds).toBe(3);

    updateBrandSettings(dir, { intro: { durationSeconds: 4.5 } });
    const resolved = resolveRenderBrand(dir);
    expect(resolved?.intro).toMatchObject({ kind: 'image', durationSeconds: 4.5, hasAudio: false });

    clearBrandIntro(dir);
    expect(readBrandSettings(dir).intro.file).toBeNull();
    expect(resolveRenderBrand(dir)).toBeUndefined();
  });
});
