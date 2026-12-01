import { vi, type Mock } from 'vitest';
import {
  DEFAULT_SETTINGS,
  VIENEU_SIZE_MB,
  VIENEU_VOICES,
  defaultBrandSettings,
  type AppSettings,
  type BootstrapInfo,
} from '@core/index';
import type { LogEvent } from '@logging/events';
import type { VoxMotionApi } from '../../preload/api';

/** An in-memory stand-in for the preload bridge, for interface tests. */
export type FakeApi = { [K in keyof VoxMotionApi]: Mock<VoxMotionApi[K]> };

export function fakeApi(bootstrap: BootstrapInfo, events: LogEvent[] = []): FakeApi {
  let saved: AppSettings = bootstrap.settings;
  const api = {
    onVoiceProgress: vi.fn(() => () => {}),
    pronunciationExport: vi.fn(async () => ({ ok: true as const, data: false })),
    vieneuStatus: vi.fn(async () => ({
      installed: false,
      installing: false,
      sizeMb: VIENEU_SIZE_MB,
      pythonFound: true,
      voices: VIENEU_VOICES,
    })),
    vieneuInstall: vi.fn(async () => ({
      ok: true as const,
      value: {
        installed: true,
        installing: false,
        sizeMb: VIENEU_SIZE_MB,
        pythonFound: true,
        voices: VIENEU_VOICES,
      },
    })),
    vieneuCancel: vi.fn(async () => {}),
    vieneuUninstall: vi.fn(async () => ({
      installed: false,
      installing: false,
      sizeMb: VIENEU_SIZE_MB,
      pythonFound: true,
      voices: VIENEU_VOICES,
    })),
    onVieNeuProgress: vi.fn(() => () => {}),
    scriptProjects: vi.fn(async () => ({ ok: true as const, data: [] })),
    scriptDelete: vi.fn(async () => ({ ok: true as const, data: true })),
    openStudio: vi.fn(async () => ({ ok: true as const, data: true })),
    scriptEdit: vi.fn(async () => ({ ok: false, error: 'invalid' }) as const),
    artwork: vi.fn(async () => ({ ok: true as const, data: { usd: 0, versions: [] } })),
    scriptQuote: vi.fn(async () => ({ ok: false, error: 'missingKey' }) as const),
    scriptRun: vi.fn(async () => ({ ok: false, error: 'missingKey' }) as const),
    scriptCancel: vi.fn(async () => {}),
    aiState: vi.fn<VoxMotionApi['aiState']>(async () => ({
      ok: true,
      data: {
        providers: [],
        routes: {},
        budget: { usdToVnd: 25000, limitUsd: 0, rates: [] },
        history: [],
        spent: 0,
      },
    })),
    aiSave: vi.fn(async () => ({ ok: false, error: 'invalid' }) as const),
    aiRoute: vi.fn(async () => ({ ok: false, error: 'invalid' }) as const),
    aiBudget: vi.fn(async () => ({ ok: false, error: 'invalid' }) as const),
    aiList: vi.fn(async () => ({ ok: false, error: 'invalid' }) as const),
    aiCheck: vi.fn(async () => ({ ok: false, error: 'invalid' }) as const),
    importRun: vi.fn(async () => ({ count: 0, issues: [] })),
    importDrop: vi.fn(async () => ({ count: 0, issues: [] })),
    importCancel: vi.fn(async () => {}),
    onImportProgress: vi.fn(() => () => {}),
    importList: vi.fn(async () => []),
    importPreview: vi.fn(async () => ''),
    libraryOverview: vi.fn(async () => ({
      counts: {},
      collections: [],
      sources: [],
      moods: [],
      colors: [],
    })),
    libraryChange: vi.fn(async () => {}),
    libraryProjects: vi.fn(async () => []),
    libraryCategories: vi.fn(async () => []),
    librarySearch: vi.fn(async () => ({ items: [], more: false })),
    libraryEditCategory: vi.fn(async ({ parentId, slug, vi, en }) => ({
      id: 1,
      parentId,
      slug,
      vi,
      en,
      path: slug,
      root: 'images',
    })),
    libraryIndex: vi.fn(async () => 0),
    libraryThumbnail: vi.fn(async () => ''),
    libraryPreview: vi.fn(async () => ''),
    libraryReview: vi.fn(async () => {}),
    libraryModel: vi.fn(async () => false),
    libraryDownloadModel: vi.fn(async () => {}),
    librarySummary: vi.fn(async () => ''),
    libraryCandidates: vi.fn(async () => ({ items: [], more: false })),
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
    typographyList: vi.fn(async () => ({ fonts: [], styles: [] })),
    typographyImport: vi.fn(async () => ({ imported: [], skipped: 0, rejected: [] })),
    typographyFont: vi.fn(async () => ''),
    typographySave: vi.fn(async (id, style) => ({ id: id ?? 'custom', style })),
    pickFlowImages: vi.fn<VoxMotionApi['pickFlowImages']>(),
    renderScript: vi.fn<VoxMotionApi['renderScript']>(),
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
    brandGet: vi.fn(async () => ({
      ok: true as const,
      value: {
        settings: defaultBrandSettings(),
        logoPreviewUrl: null,
        introPreviewUrl: null,
      },
    })),
    brandUpdate: vi.fn(async () => ({
      ok: true as const,
      value: {
        settings: defaultBrandSettings(),
        logoPreviewUrl: null,
        introPreviewUrl: null,
      },
    })),
    brandUploadLogo: vi.fn(async () => ({ ok: true as const, value: null })),
    brandClearLogo: vi.fn(async () => ({
      ok: true as const,
      value: {
        settings: defaultBrandSettings(),
        logoPreviewUrl: null,
        introPreviewUrl: null,
      },
    })),
    brandUploadIntro: vi.fn(async () => ({ ok: true as const, value: null })),
    brandClearIntro: vi.fn(async () => ({
      ok: true as const,
      value: {
        settings: defaultBrandSettings(),
        logoPreviewUrl: null,
        introPreviewUrl: null,
      },
    })),
    postsLoad: vi.fn<VoxMotionApi['postsLoad']>(),
    postsQuote: vi.fn<VoxMotionApi['postsQuote']>(),
    postsGenerate: vi.fn<VoxMotionApi['postsGenerate']>(),
    postsSave: vi.fn<VoxMotionApi['postsSave']>(),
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
