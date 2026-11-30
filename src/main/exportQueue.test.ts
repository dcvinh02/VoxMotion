import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { defaultExportPreset, exportSize, exportStem } from '@core/project/exportQueue';
import { ExportQueue, queueDestination } from './exportQueue';

it('expands every filename variable and resolves filesystem and queue collisions', () => {
  const date = new Date('2026-11-29T12:34:56.000Z');
  expect(
    exportStem(
      '{project}/{preset}-{ratio}-{resolution}-{date}-{time}-{version}',
      'Dự án',
      defaultExportPreset,
      date,
      2,
    ),
  ).toBe('Dự án-TikTok-9x16-1080x1920-2026-11-29-123456-2');
  expect(exportSize({ ...defaultExportPreset, ratio: '16:9', resolution: 2160 })).toEqual({
    width: 3840,
    height: 2160,
  });
  const folder = mkdtempSync(join(tmpdir(), 'vox-queue-'));
  try {
    const first = join(folder, 'clip.mp4');
    writeFileSync(first, 'previous');
    const next = join(folder, 'clip-2.mp4');
    expect(queueDestination(folder, 'clip', 'mp4', true, new Set())).toBe(first);
    expect(queueDestination(folder, 'clip', 'mp4', false, new Set())).toBe(next);
    expect(queueDestination(folder, 'clip', 'mp4', false, new Set([next]))).toBe(
      join(folder, 'clip-3.mp4'),
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

it('runs three projects with three presets at concurrency 3, including pause, cancellation and retry', async () => {
  let active = 0,
    peak = 0;
  const queue = new ExportQueue(async (_entry, signal, progress) => {
    active++;
    peak = Math.max(peak, active);
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 65);
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            reject(signal.reason);
          },
          { once: true },
        );
      });
      progress(0.8);
    } finally {
      active--;
    }
  });
  queue.concurrency = 3;
  for (let project = 0; project < 3; project++)
    for (let p = 0; p < 3; p++)
      queue.add(
        String(project),
        'Project ' + project,
        { ...defaultExportPreset, name: 'Preset ' + p },
        `${project}-${p}.mp4`,
      );
  queue.pump();
  expect(queue.state().rows.filter((row) => row.status === 'running')).toHaveLength(3);
  const [first, second] = queue.state().rows;
  await Promise.resolve();
  queue.control('pause', first!.id);
  queue.control('cancel', second!.id);
  await expect
    .poll(() =>
      queue
        .state()
        .rows.slice(0, 2)
        .map((row) => row.status),
    )
    .toEqual(['paused', 'cancelled']);
  queue.control('retry', first!.id);
  queue.control('retry', second!.id);
  await expect.poll(() => queue.state().rows.filter((row) => row.status === 'done').length).toBe(9);
  expect(peak).toBe(3);
});
