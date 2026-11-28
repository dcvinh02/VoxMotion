import { PAPER_MATERIALS } from '@core/paper';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readWavInfo } from '@audio/wav';
import { migrateProject } from '@core/project/migrate';
import {
  appendRunLog,
  exportFileFor,
  prepareDemoProject,
  recordExport,
  slugify,
} from './demoProject';
import { resolveRenderRuntime } from './renderRuntime';

let data: string;
beforeEach(() => {
  data = mkdtempSync(join(tmpdir(), 'voxmotion-demo-'));
});
afterEach(() => rmSync(data, { recursive: true, force: true }));

const NOW = new Date('2026-11-27T09:00:00Z');

describe('demo project folder (SPEC 10)', () => {
  it('creates demo-projects/<date>_<name>/ with project.json and a copy of the music', () => {
    const folder = prepareDemoProject(data, '9:16', NOW);
    expect(folder.dir).toBe(join(data, 'demo-projects', '2026-11-27_video-mau-kiem-tra-dung'));
    const project = migrateProject(JSON.parse(readFileSync(folder.projectFile, 'utf8')));
    expect(project.settings.format).toBe('9:16');
    expect(project.meta.demo).toBe(true);
    const wav = readWavInfo(readFileSync(join(folder.dir, 'assets', 'demo-music.wav')));
    expect(wav.durationSec).toBeCloseTo(10);
  });

  it('persists a mock marker in a separate project folder', () => {
    const regular = prepareDemoProject(data, '9:16', NOW);
    const mock = prepareDemoProject(data, '9:16', NOW, undefined, true);
    expect(mock.dir).not.toBe(regular.dir);
    expect(migrateProject(JSON.parse(readFileSync(mock.projectFile, 'utf8'))).meta.mock).toBe(true);
    expect(migrateProject(JSON.parse(readFileSync(regular.projectFile, 'utf8'))).meta.mock).toBe(
      false,
    );
  });

  it('reuses the folder for other formats and records each export once', () => {
    const first = prepareDemoProject(data, '9:16', NOW);
    recordExport(first, '9:16', NOW);
    const second = prepareDemoProject(data, '16:9', NOW);
    expect(second.dir).toBe(first.dir);
    recordExport(second, '16:9', NOW);
    const project = recordExport(second, '16:9', NOW);
    expect(project.exports.map((e) => e.format).sort()).toEqual(['16:9', '9:16']);
    expect(project.exports.find((e) => e.format === '16:9')).toMatchObject({
      file: 'exports/video-16x9.mp4',
      width: 1920,
      height: 1080,
      durationInFrames: 300,
    });
    expect(exportFileFor(second.dir, '4:5')).toBe(join(second.dir, 'exports', 'video-4x5.mp4'));
  });

  it('copies the current default and custom material into an existing demo project', () => {
    const first = prepareDemoProject(data, '9:16', NOW);
    recordExport(first, '9:16', NOW);
    const custom = { ...PAPER_MATERIALS.aged, name: 'Giấy ố' };
    const defaults = { paper: custom.name, customPapers: [custom], paperIntensity: 0 };
    const second = prepareDemoProject(data, '1:1', NOW, defaults);
    const saved = migrateProject(JSON.parse(readFileSync(second.projectFile, 'utf8')));
    expect(saved.settings).toMatchObject(defaults);
    expect(saved.exports).toHaveLength(1);
  });

  it('keeps a run log', () => {
    const folder = prepareDemoProject(data, '1:1', NOW);
    appendRunLog(folder.dir, { event: 'render started', format: '1:1' }, NOW);
    appendRunLog(folder.dir, { event: 'render finished', durationMs: 1200 }, NOW);
    const lines = readFileSync(join(folder.dir, 'run-log.jsonl'), 'utf8').trim().split('\n');
    expect(lines.map((l) => JSON.parse(l).event)).toEqual(['render started', 'render finished']);
  });

  it('makes accent-free folder names', () => {
    expect(slugify('Lịch sử xe đạp: 1817 → nay!')).toBe('lich-su-xe-dap-1817-nay');
  });
});

describe('render runtime paths', () => {
  it('uses resources when packaged and reports what is missing', () => {
    const runtime = resolveRenderRuntime({
      packaged: true,
      resourcesPath: join(data, 'Resources'),
      projectRoot: data,
      platform: 'win32',
      arch: 'x64',
    });
    expect(runtime.bundleDir).toBe(join(data, 'Resources', 'remotion-bundle'));
    expect(runtime.binariesDirectory).toBe(
      join(
        data,
        'Resources',
        'app.asar.unpacked',
        'node_modules',
        '@remotion',
        'compositor-win32-x64-msvc',
      ),
    );
    expect(runtime.missing.length).toBe(3);
  });

  it('uses build folders in development', () => {
    const runtime = resolveRenderRuntime({
      packaged: false,
      resourcesPath: '',
      projectRoot: data,
      platform: 'darwin',
      arch: 'arm64',
    });
    expect(runtime.bundleDir).toBe(join(data, 'out', 'remotion-bundle'));
    expect(runtime.binariesDirectory).toBeNull();
    expect(existsSync(runtime.bundleDir)).toBe(false);
  });
});
