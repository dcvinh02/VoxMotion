import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { encodeWav } from '../../src/audio/wav';
import { defaultExportPreset } from '../../src/core/project/exportQueue';
import { createDemoProject } from '../../src/core/project/demo';
import { AssetSchema, TrackSchema } from '../../src/core/project/schema';
import { normalizeSpeech } from '../../src/core/speech/normalize';
import { TEXT_STYLES } from '../../src/core/textStyles';
import { dataFolderOf, launchApp, makeDataDir } from './helpers';

test('scans physical media, blocks export and opens timeline at a fixable defect', async () => {
  const home = makeDataDir();
  const { app, page } = await launchApp(home.dir, 'en');
  try {
    const folder = join(dataFolderOf(home.dir), 'projects', '2026-11-28_script-qa');
    mkdirSync(join(folder, 'assets'), { recursive: true });
    const file = join(folder, 'project.json');
    const project = createDemoProject('9:16', new Date('2026-11-28'), 'qa-fixture');
    project.meta.title = 'QA fixture';
    const voiceFile = 'assets/voice-' + 'a'.repeat(64) + '.wav';
    const narration = 'Street trees provide shade.';
    project.script = {
      status: 'approved',
      promptVersion: 'script-v1',
      scenes: [{ id: 'scene', title: 'Shade', narration, sourceIds: [] }],
      voiceChoice: {
        provider: 'recorded',
        model: 'recorded',
        voice: 'recorded',
        language: 'en-US',
      },
      voices: [
        {
          sceneId: 'scene',
          signature: 'a'.repeat(64),
          file: voiceFile,
          durationMs: 6000,
          recorded: true,
          normalization: normalizeSpeech(narration, 'en-US'),
          words: [],
        },
      ],
    };
    project.assets = [
      { id: 'voice', type: 'audio', file: voiceFile, source: 'recorded' },
      { id: 'music', type: 'audio', file: 'assets/music.wav', license: 'CC0' },
      { id: 'broken', type: 'svg', file: 'assets/broken.svg', license: 'CC0' },
      { id: 'font', type: 'font', file: 'assets/latin.woff2', license: 'OFL' },
    ].map((asset) => AssetSchema.parse(asset));
    project.timeline = {
      fps: 30,
      durationInFrames: 180,
      tracks: [
        {
          id: 'scenes',
          kind: 'scenes',
          clips: [{ id: 'scene', track: 'scenes', start: 0, duration: 180 }],
        },
        {
          id: 'text',
          kind: 'text',
          clips: [
            {
              id: 'bad-title',
              track: 'text',
              start: 30,
              duration: 30,
              assetRef: 'font',
              transform: { x: 0.01 },
              props: { text: 'Đường phố', textStyle: TEXT_STYLES[0] },
            },
          ],
        },
        {
          id: 'visual',
          kind: 'visual',
          clips: [
            { id: 'bad-image', track: 'visual', start: 60, duration: 50, assetRef: 'broken' },
          ],
        },
        {
          id: 'voice',
          kind: 'voice',
          clips: [{ id: 'voice', track: 'voice', start: 0, duration: 180, assetRef: 'voice' }],
        },
        {
          id: 'music',
          kind: 'music',
          clips: [
            {
              id: 'music',
              track: 'music',
              start: 0,
              duration: 30,
              assetRef: 'music',
              props: { fadeOut: 0 },
            },
          ],
        },
      ].map((track) => TrackSchema.parse(track)),
    };
    writeFileSync(file, JSON.stringify(project));
    const tone = (size: number, sample: (time: number) => number) =>
      encodeWav(
        Float32Array.from({ length: size * 48000 }, (_, i) => sample(i / 48000)),
        { channels: 1 },
      );
    writeFileSync(
      join(folder, voiceFile),
      tone(6, (time) => (time < 1.4 || time > 4.4 ? Math.sin(time * Math.PI * 660) * 0.9 : 0)),
    );
    writeFileSync(
      join(folder, 'assets/music.wav'),
      tone(1, (time) => Math.sin(time * Math.PI * 430) * 0.9),
    );
    writeFileSync(join(folder, 'assets/broken.svg'), '<svg><g></svg>');
    copyFileSync(
      'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2',
      join(folder, 'assets/latin.woff2'),
    );

    await page.getByTestId('nav-projects').click();
    await page.getByLabel('Open saved script').selectOption(file);
    await expect(page.getByTestId('flow-step-5')).toBeEnabled();
    await page.getByTestId('flow-step-5').click();
    const qa = page.locator('.vm-qa');
    for (const report of [
      'Text is clipped',
      'Unreadable image',
      'Font is missing characters used in the text',
      'Unexpected silence',
      'Music ends abruptly',
      'Mix differs from the loudness target or is close to clipping',
    ])
      await expect(qa.getByText(report, { exact: true })).toBeVisible();
    await expect(page.getByTestId('flow-export')).toBeDisabled();
    expect(await page.evaluate((path) => window.voxmotion.renderScript(path), file)).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining('QA blocked') },
    });
    expect(
      await page.evaluate(
        ({ path, preset }) =>
          window.voxmotion.exportQueue({
            action: 'add',
            file: path,
            presets: [preset],
            template: '{project}',
            collision: 'number',
          }),
        { path: file, preset: defaultExportPreset },
      ),
    ).toMatchObject({ ok: false, error: 'qaBlocked' });
    await qa
      .getByRole('listitem')
      .filter({ hasText: 'Text is clipped' })
      .getByRole('button', { name: 'Go to' })
      .click();
    await expect(page.locator('.vm-tl output').filter({ hasText: /^30 \/ 179$/ })).toBeVisible();
    await page.getByTestId('flow-step-5').click();
    await qa
      .getByRole('listitem')
      .filter({ hasText: 'Text is clipped' })
      .getByRole('button', { name: 'Auto-fix' })
      .click();
    await expect(page.getByTestId('cut-undo')).toBeEnabled();
    await page.getByTestId('cut-save').click();
    await expect
      .poll(
        () =>
          JSON.parse(readFileSync(file, 'utf8')).timeline.tracks.find(
            (track: { kind: string }) => track.kind === 'text',
          ).clips[0].transform.x,
      )
      .toBe(0.5);
    await page.getByTestId('flow-step-5').click();
    await expect(qa.getByText('Unreadable image', { exact: true })).toBeVisible();
    await expect(qa.getByText('Text is clipped', { exact: true })).toHaveCount(0);
  } finally {
    await app.close();
    home.cleanup();
  }
});
