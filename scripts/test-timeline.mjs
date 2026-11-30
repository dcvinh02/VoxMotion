// Helpers for the isolated MockProvider Electron flow.
import { RenderInternals } from '@remotion/renderer';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { PNG } from 'pngjs';
export async function editTimeline(page, home) {
  const tl = page.locator('.vm-tl');
  const row = tl.locator('[data-kind="visual"]').first();
  const clips = row.locator('.vm-tl-clip');
  const cmd = (name) => page.getByTestId('cut-' + name);
  const paper = tl.locator('.vm-tl-inspector fieldset').first();
  const kraft = paper.getByRole('button', { name: 'kraft', exact: true });
  await kraft.click();
  await expect(kraft).toHaveAttribute('aria-pressed', 'true');
  await cmd('undo').click();
  await expect(kraft).toHaveAttribute('aria-pressed', 'false');
  const firstScene = tl.locator('[data-kind="scenes"] .vm-tl-clip').first();
  await firstScene.click();
  await kraft.click();
  await expect(kraft).toHaveAttribute('aria-pressed', 'true');
  await cmd('undo').click();
  await expect(kraft).toHaveAttribute('aria-pressed', 'false');
  const images = join(home, 'VoxMotion/library/images/animals');
  mkdirSync(images, { recursive: true });
  for (const [name, color] of [
    ['Ochre', '#ad6954'],
    ['Slate', '#546d82'],
  ])
    writeFileSync(
      join(images, name + '.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><circle cx="100" cy="100" r="97" fill="' +
        color +
        '"/></svg>',
    );
  await page.evaluate(async () => {
    const api = globalThis.window.voxmotion;
    await api.libraryIndex();
    for (const a of (await api.librarySearch({ kinds: ['svg'] })).items)
      await api.libraryReview(a.id, 'approved');
  });
  await row.locator('header button').click();
  await tl.getByRole('button', { name: 'Ochre', exact: true }).click();
  await expect(clips).toHaveCount(1);
  const clip = clips.first();
  const geometry = () => clip.evaluate((e) => [e.dataset.start, e.dataset.duration, e.dataset.id]);
  const original = await geometry();
  await clip.click({ button: 'right' });
  await tl.getByRole('button', { name: 'Slate', exact: true }).click();
  await expect(clip).toHaveAttribute('title', 'Slate');
  expect(await geometry()).toEqual(original);
  await cmd('undo').click();
  await expect(clip).toHaveAttribute('title', 'Ochre');
  await cmd('redo').click();
  await expect(clip).toHaveAttribute('title', 'Slate');
  for (const a of ['lock', 'hide', 'mute']) {
    await cmd(a).click();
    await expect(cmd(a)).toHaveAttribute('aria-pressed', 'true');
    await cmd('undo').click();
    await expect(cmd(a)).toHaveAttribute('aria-pressed', 'false');
  }
  for (const [a, count] of [
    ['duplicate', 2],
    ['delete', 0],
  ]) {
    await cmd(a).click();
    await expect(clips).toHaveCount(count);
    await cmd('undo').click();
    await expect(clips).toHaveCount(1);
  }
  await clip.click();
  await tl.focus();
  await page.keyboard.press('ArrowRight');
  await cmd('split').click();
  await expect(clips).toHaveCount(2);
  await cmd('undo').click();
  for (const edge of ['left', 'right']) {
    const handle = clip.locator('.vm-tl-edge.' + edge);
    await handle.scrollIntoViewIfNeeded();
    const box = await handle.boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + (edge === 'left' ? 55 : -55), y, { steps: 4 });
    await page.mouse.up();
    await expect.poll(geometry).not.toEqual(original);
    await cmd('undo').click();
    expect(await geometry()).toEqual(original);
  }
  const lane = row.locator('.vm-tl-lane');
  const width = (await lane.boundingBox()).width;
  await clip.dragTo(lane, {
    sourcePosition: { x: 9, y: 12 },
    targetPosition: { x: Math.round(width * 0.25), y: 20 },
  });
  expect(Number((await geometry())[0])).toBeGreaterThan(0);
  await cmd('undo').click();
  await tl.locator('[data-testid="cut-layer"]').click();
  const layers = tl.locator('[data-kind="visual"] header');
  await expect(layers).toHaveCount(2);
  const ids = () => layers.evaluateAll((nodes) => nodes.map((n) => n.parentElement.dataset.lane));
  const order = await ids();
  await layers.first().dragTo(layers.last());
  expect(await ids()).toEqual([...order].reverse());
  await cmd('undo').click();
  expect(await ids()).toEqual(order);
  await cmd('undo').click();
  await expect(layers).toHaveCount(1);
  const stage = tl.locator('.vm-tl-stage');
  for (const handle of await stage.locator('.vm-tl-handle button').all()) {
    await handle.scrollIntoViewIfNeeded();
    const b = await handle.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 18, b.y + b.height / 2 + 10, { steps: 4 });
    await page.mouse.up();
    await expect(clip.locator('.vm-tl-key')).toHaveCount(1);
    await cmd('undo').click();
    await expect(clip.locator('.vm-tl-key')).toHaveCount(0);
  }
  await row.locator('header button').click();
  await tl
    .getByRole('button', { name: 'Ochre', exact: true })
    .dragTo(lane, { targetPosition: { x: Math.round(width * 0.5), y: 18 } });
  await expect(clips).toHaveCount(2);
  await cmd('undo').click();
  await expect(clips).toHaveCount(1);
  await tl.locator('.vm-tl-bar select').selectOption('16:9');
  await cmd('undo').click();
  await expect(tl.locator('.vm-tl-bar select')).toHaveValue('1:1');
  const zoom = tl.locator('.vm-tl-bar input[type=range]').nth(1);
  await zoom.focus();
  await page.keyboard.press('ArrowRight');
  await expect(zoom).toHaveValue('2');
  await page.keyboard.press('ArrowLeft');
  await tl.focus();
  await page.keyboard.press('Space');
  await expect
    .poll(async () => parseInt(await tl.locator('output').innerText(), 10))
    .toBeGreaterThan(2);
  await page.keyboard.press('Space');
  await cmd('save').click();
  await expect(cmd('save')).toBeDisabled();
  await tl.locator('[data-kind="scenes"] .vm-tl-clip').first().click();
  await tl.focus();
  await page.keyboard.press('Home');
  const input = tl.locator('.vm-tl-bar input[type=range]').first();
  await input.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowRight');
  await expect(tl.locator('output')).toHaveText(/^15 \/ /);
  await page.evaluate(() => globalThis.document.fonts.ready);
  return PNG.sync.read(await stage.screenshot());
}
export async function compareFrame(path, image) {
  const png = path + '.frame15.png';
  await RenderInternals.callFf({
    bin: 'ffmpeg',
    args: [
      '-v',
      'error',
      '-ss',
      '0.5',
      '-i',
      path,
      '-vf',
      `scale=${image.width}:${image.height}`,
      '-frames:v',
      '1',
      '-y',
      png,
    ],
    indent: false,
    logLevel: 'error',
    binariesDirectory: null,
  });
  const frame = PNG.sync.read(readFileSync(png));
  expect([frame.width, frame.height]).toEqual([image.width, image.height]);
  let sum = 0;
  for (let i = 0; i < frame.data.length; i++)
    if (i % 4 !== 3) sum += Math.abs(frame.data[i] - image.data[i]);
  const mae = sum / (frame.width * frame.height * 3);
  expect(mae).toBeLessThan(10);
  console.log('Timeline preview vs MP4, frame 15: mean absolute RGB error', mae.toFixed(2));
}

export async function benchmarkTimeline(page) {
  const { file, original } = await page.evaluate(async () => {
    const api = globalThis.window.voxmotion;
    const file = globalThis.localStorage.getItem('flow-file');
    const { document: p } = (await api.scriptEdit(file, { action: 'cutOpen' })).data;
    const original = p.timeline;
    const timeline = structuredClone(original);
    timeline.durationInFrames = 9000;
    const image = timeline.tracks.find((t) => t.kind === 'visual').clips[0];
    const voice = timeline.tracks.find((t) => t.kind === 'voice').clips[0];
    for (const lane of timeline.tracks) lane.clips = [];
    const kinds = ['visual', 'music', 'voice', 'text', 'sfx', 'ambience'];
    for (let i = 0; i < 300; i++) {
      const kind = kinds[i % kinds.length];
      const lane = timeline.tracks.find((t) => t.kind === kind);
      const clip = ['visual', 'text'].includes(kind) ? image : voice;
      lane.clips.push({
        ...clip,
        track: kind,
        assetRef: kind === 'text' ? null : clip.assetRef,
        id: 'bench-' + i,
        start: i * 30,
        duration: 30,
        props: kind === 'text' ? { text: 'VoxMotion', editorLayer: true } : clip.props,
      });
    }
    const saved = await api.scriptEdit(file, {
      action: 'cutSave',
      timeline,
      revision: p.script.history?.at(-1)?.id,
      updatedAt: p.meta.updatedAt,
      format: p.settings.format,
    });
    if (!saved.ok) throw Error(saved.error);
    return { file, original };
  });
  await page.getByTestId('flow-step-4').click();
  const tl = page.locator('.vm-tl');
  await expect(tl.locator('.vm-tl-clip')).toHaveCount(300);
  const latency = await tl.evaluate(async (node) => {
    const range = node.querySelector('.vm-tl-bar input[type=range]');
    const times = [];
    for (let i = 1; i <= 10; i++) {
      const now = performance.now();
      Object.getOwnPropertyDescriptor(globalThis.HTMLInputElement.prototype, 'value').set.call(
        range,
        String(i * 861),
      );
      range.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
      await new Promise((r) =>
        globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(r)),
      );
      if (!node.querySelector('output').textContent.startsWith(String(i * 861) + ' /'))
        throw Error('Frame did not update');
      times.push(performance.now() - now);
    }
    return Math.max(...times);
  });
  expect(latency).toBeLessThan(250);
  console.log('300 clips / 5 minutes, worst of 10 seeks (ms):', latency.toFixed(1));
  await page.getByTestId('flow-step-5').click();
  await page.evaluate(
    async ({ file, original }) => {
      const api = globalThis.window.voxmotion;
      const { document: p } = (await api.scriptEdit(file, { action: 'cutOpen' })).data;
      const r = await api.scriptEdit(file, {
        action: 'cutSave',
        timeline: original,
        revision: p.script.history?.at(-1)?.id,
        updatedAt: p.meta.updatedAt,
        format: p.settings.format,
      });
      if (!r.ok) throw Error(r.error);
    },
    { file, original },
  );
}
