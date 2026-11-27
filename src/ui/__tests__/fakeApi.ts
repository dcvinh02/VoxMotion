import { vi, type Mock } from 'vitest';
import { DEFAULT_SETTINGS, type AppSettings, type BootstrapInfo } from '@core/index';
import type { LogEvent } from '@logging/events';
import type { VoxMotionApi } from '../../preload/api';

/** An in-memory stand-in for the preload bridge, for interface tests. */
export type FakeApi = { [K in keyof VoxMotionApi]: Mock<VoxMotionApi[K]> };

export function fakeApi(bootstrap: BootstrapInfo, events: LogEvent[] = []): FakeApi {
  let saved: AppSettings = bootstrap.settings;
  const api = {
    getBootstrap: vi.fn(async () => bootstrap),
    updateSettings: vi.fn(async (patch: Partial<AppSettings>) => {
      saved = { ...saved, ...patch };
      return saved;
    }),
    copyText: vi.fn(async () => {}),
    openDataFolder: vi.fn(async () => {}),
    showItemInFolder: vi.fn(async () => {}),
    dataInfo: vi.fn(async () => ({ dataDir: '/data/VoxMotion', defaultDir: '/data/VoxMotion' })),
    chooseDataFolder: vi.fn(async () => null),
    moveDataFolder: vi.fn(async () => ({
      ok: true as const,
      value: { dataDir: '/new', files: 1, bytes: 1 },
    })),
    cancelDataMove: vi.fn(async () => {}),
    onDataMoveProgress: vi.fn(() => () => {}),
    log: vi.fn(),
    queryLogs: vi.fn(async () => ({ events, total: events.length })),
    logProjects: vi.fn(async () => []),
    exportLogs: vi.fn(async () => ({ ok: true as const, value: null })),
    clearLogs: vi.fn(async () => 0),
    onLogsChanged: vi.fn(() => () => {}),
    renderDemo: vi.fn(async () => ({
      ok: true as const,
      value: {
        output: '/data/demo/exports/video-16x9.mp4',
        width: 1920,
        height: 1080,
        fps: 30,
        durationInFrames: 300,
        bytes: 1000,
        projectDir: '/data/demo',
        format: '16:9' as const,
      },
    })),
    cancelRender: vi.fn(async () => {}),
    onRenderProgress: vi.fn(() => () => {}),
  } satisfies VoxMotionApi;
  return api as unknown as FakeApi;
}

export function bootstrapWith(
  settings: Partial<AppSettings> = {},
  systemLanguage: BootstrapInfo['systemLanguage'] = 'vi',
): BootstrapInfo {
  return {
    settings: { ...DEFAULT_SETTINGS, ...settings },
    systemLanguage,
    platform: 'darwin',
    appVersion: '0.0.0',
  };
}
