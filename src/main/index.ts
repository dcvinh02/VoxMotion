import { scheduleReleaseUpdates } from './releaseUpdates';
import type { QaIssue } from '@core/project/qa';
import { scanProjectQa } from './projectQa';
import { qaMedia } from './projectQaMedia';
import type { Project } from '@core/project/schema';
import { BatchQueue } from './batchQueue';
import { readBatchTopics } from './batchTopics';
import { batchCommand, type BatchReply } from '@core/project/batch';
import { ExportQueue, exportArtifacts, queueDestination } from './exportQueue';
import { queueCommand, exportStem } from '@core/project/exportQueue';
import { Notification } from 'electron';
import { projectAction } from '@core/project/workspace';
import {
  atomicProjectFile,
  copyProject,
  cleanProjectTrash,
  moveProject,
  nextProjectFolder,
  projectLocation,
  readProjectBackup,
} from './projectWorkspace';
import lighthouseExample from '../library/artwork-examples/lighthouse.svg?raw';
import cameraExample from '../library/artwork-examples/camera.svg?raw';
import { createHash, randomUUID } from 'node:crypto';
import { cleanArtwork, drawArtwork, gradeSchema } from './artwork';
import { audioDuration, audioPreview } from '../audio/decode';
import { editorCommand } from '@core/project/scriptEditor';
import { pronunciationFile } from '../core/speech/pronunciation';
import { editScript, isProjectBusy, withApprovedCut, scriptProjects } from './scriptEditor';
import { generateScript, saveScriptDraft, scriptDraftPath, scriptQuote } from './scriptDraft';
import { readWavInfo } from '../audio/wav';
import {
  downloadRecognitionModels,
  tagAudioWithModel,
  tagImageWithModel,
  segmentPhoto,
} from '../library/recognitionModels';
import { tagAudio } from '../library/autoTag';
import { LibraryStore } from '../library/store';
import { indexLibraryFiles } from '../library/indexFiles';
import { z } from 'zod';
import {
  approveImports,
  exportLibraryPackage,
  importLibraryPackage,
  pendingImports,
  stageImports,
  stagedPreview,
} from '../library/imports';
import { captureThumbnail, makeThumbnail } from '../library/thumbnails';
import { downloadLibraryModel, modelAvailable, semanticSearch } from '../library/semantic';
import { libraryQuery } from '@core/library';
import { isImportAudio, type ImportProgress } from '@core/libraryImport';
import { FONT_EXTENSIONS } from '@core/textStyles';
import { importFonts, listTypography, readFont, saveTextStyle } from './typographyLibrary';
import {
  mkdirSync,
  statSync,
  rmSync,
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import {
  nativeImage,
  BrowserWindow,
  app,
  clipboard,
  dialog,
  ipcMain,
  nativeTheme,
  safeStorage,
  shell,
  type WebContents,
} from 'electron';
import {
  APP_NAME,
  AppError,
  DATA_FILES,
  DATA_FOLDER_NAME,
  IPC,
  classifyError,
  resolveLanguage,
  type BootstrapInfo,
  type DataInfo,
  type DialogLabels,
  type IpcResult,
  type MoveProgress,
  type ResolvedTheme,
} from '@core/index';
import { consoleSink } from '@logging/logger';
import { LOG_CATEGORIES, LOG_LEVELS, type LogQuery } from '@logging/events';
import { LogService, type ExportFormat } from '@logging/service';
import { VIDEO_FORMAT_IDS, type VideoFormat } from '@core/project/formats';
import { DataLocation, ensureDataLayout } from './dataDir';
import { resolveRenderRuntime } from './renderRuntime';
import { RenderService } from './renderService';
import { moveDataDirectory } from './dataMove';
import { SettingsStore } from './settings-store';
import { ProviderError } from '../providers';
import { AiService, aiResult } from './ai-service';

const mockMode = import.meta.env.DEV ? process.env.VOXMOTION_MOCK === '1' : false;
let ai: AiService | undefined;
function aiService() {
  if (!ai) throw new ProviderError('storage');
  return ai;
}

// VOXMOTION_HOME gives tests (and power users) a separate profile and default data folder.
const home = process.env.VOXMOTION_HOME;
if (home) app.setPath('userData', join(home, 'profile'));

app.setName(APP_NAME);

let mainWindow: BrowserWindow | null = null;
let location: DataLocation;
let dataDir: string;
let settings: SettingsStore;
let logs: LogService;
let libraryBusy = 0;
let moveController: AbortController | null = null;
let renders: RenderService;
const revealable = new Set<string>();

const log = () => logs.logger;

function systemLanguage() {
  const switched = app.commandLine.hasSwitch('lang')
    ? app.commandLine.getSwitchValue('lang')
    : undefined;
  if (switched) return resolveLanguage([switched]);
  return resolveLanguage([...app.getPreferredSystemLanguages(), app.getLocale()]);
}

function platform(): BootstrapInfo['platform'] {
  const p = process.platform;
  return p === 'darwin' || p === 'win32' || p === 'linux' ? p : 'other';
}

function resolvedTheme(): ResolvedTheme {
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

// Matches the app background tokens so there is no white flash on start.
const WINDOW_BACKGROUND: Record<ResolvedTheme, string> = { light: '#F3F0E8', dark: '#0B0B0D' };

/** Tells open windows that the log has new events (at most every 300 ms). */
let logNotifyTimer: ReturnType<typeof setTimeout> | null = null;
function notifyLogsChanged(): void {
  if (logNotifyTimer) return;
  logNotifyTimer = setTimeout(() => {
    logNotifyTimer = null;
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send(IPC.logChanged);
  }, 300);
}

/** Finds (or creates) the data folder and makes sure it has the full SPEC 4 layout. */
function openDataFolder(): void {
  const profile = app.getPath('userData');
  const defaultDir = home
    ? join(home, DATA_FOLDER_NAME)
    : join(app.getPath('documents'), DATA_FOLDER_NAME);
  location = new DataLocation(profile, defaultDir);
  dataDir = location.get();
  // Settings from version 0.1 lived in the profile folder; carry them over once.
  const legacy = join(profile, DATA_FILES.settings);
  try {
    const hadSettings = existsSync(join(dataDir, DATA_FILES.settings));
    ensureDataLayout(dataDir);
    if (existsSync(legacy) && !hadSettings)
      copyFileSync(legacy, join(dataDir, DATA_FILES.settings));
  } catch (error) {
    // The saved place is unusable (e.g. a removed external drive): fall back to the default.
    console.error('Data folder unusable, using the default one', classifyError(error).details);
    dataDir = defaultDir;
    ensureDataLayout(dataDir);
    location.set(dataDir);
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: APP_NAME,
    show: false,
    backgroundColor: WINDOW_BACKGROUND[resolvedTheme()],
    // macOS: content runs under the title bar, traffic lights sit on the sidebar.
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 18, y: 20 } }
      : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    log().error('renderer process gone', details);
  });

  // Never open other sites inside the app window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.ELECTRON_RENDERER_URL;
    if (devUrl && url.startsWith(devUrl)) return;
    if (url.startsWith('file://')) return;
    event.preventDefault();
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

function asError(error: unknown): IpcResult<never> {
  const { kind, details } = classifyError(error);
  return { ok: false, error: { kind, message: details } };
}

/** Keeps only known fields of a query coming from the renderer. */
function sanitizeQuery(raw: unknown): LogQuery {
  const q = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const pick = <T extends string>(values: unknown, allowed: readonly T[]) =>
    Array.isArray(values) ? values.filter((v): v is T => allowed.includes(v as T)) : undefined;
  return {
    levels: pick(q.levels, LOG_LEVELS),
    categories: pick(q.categories, LOG_CATEGORIES),
    projectId: q.projectId === null || typeof q.projectId === 'string' ? q.projectId : undefined,
    from: typeof q.from === 'string' ? q.from : undefined,
    to: typeof q.to === 'string' ? q.to : undefined,
    search: typeof q.search === 'string' ? q.search.slice(0, 200) : undefined,
    limit: typeof q.limit === 'number' ? q.limit : undefined,
    offset: typeof q.offset === 'number' ? q.offset : undefined,
  };
}

function labelsOf(raw: unknown): DialogLabels {
  const l = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : undefined);
  const filters =
    typeof l.filters === 'object' && l.filters !== null
      ? Object.fromEntries(
          Object.entries(l.filters as Record<string, unknown>).map(([k, v]) => [k, str(v) ?? k]),
        )
      : undefined;
  return {
    title: str(l.title) ?? APP_NAME,
    buttonLabel: str(l.buttonLabel),
    defaultName: str(l.defaultName),
    filters,
  };
}

function registerIpc(): void {
  ipcMain.handle(IPC.aiState, () => aiResult(() => aiService().state()));
  ipcMain.handle(IPC.aiSave, (_event, input: unknown) => aiResult(() => aiService().save(input)));
  ipcMain.handle(IPC.aiRoute, (_event, input: unknown) => aiResult(() => aiService().route(input)));
  ipcMain.handle(IPC.aiBudget, (_event, input: unknown) =>
    aiResult(() => aiService().budget(input)),
  );
  ipcMain.handle(IPC.aiList, (_event, id: unknown, kind: unknown, refresh: unknown) =>
    aiResult(() => aiService().list(id, kind, refresh)),
  );
  ipcMain.handle(IPC.aiCheck, (_event, input: unknown, save: unknown) =>
    aiResult(() => aiService().check(input, save)),
  );
  ipcMain.handle(IPC.getBootstrap, (): BootstrapInfo => ({
    settings: settings.get(),
    systemLanguage: systemLanguage(),
    platform: platform(),
    packaged: app.isPackaged,
    appVersion: __VOXMOTION_VERSION__,
    mockMode,
  }));

  ipcMain.handle(IPC.updateSettings, (_event, patch: unknown) => {
    const previous = settings.get();
    const next = settings.update(patch);
    nativeTheme.themeSource = next.theme;
    log().event({
      category: 'action',
      message: 'settings updated',
      data: {
        fields: Object.keys(next).filter(
          (key) => previous[key as keyof typeof next] !== next[key as keyof typeof next],
        ),
      },
    });
    return next;
  });

  ipcMain.handle(IPC.copyText, (_event, value: unknown) => {
    if (typeof value === 'string') clipboard.writeText(value.slice(0, 100_000));
  });

  ipcMain.handle(IPC.openDataFolder, async () => {
    const error = await shell.openPath(dataDir);
    if (error) throw new Error(error);
  });

  ipcMain.handle(IPC.showItemInFolder, (_event, path: unknown) => {
    // Only reveal files the app itself just wrote.
    if (typeof path === 'string' && revealable.has(path)) shell.showItemInFolder(path);
  });

  ipcMain.handle(IPC.dataInfo, (): DataInfo => ({ dataDir, defaultDir: location.defaultDir }));

  ipcMain.handle(IPC.chooseDataFolder, async (event, rawLabels: unknown) => {
    const labels = labelsOf(rawLabels);
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: labels.title,
      buttonLabel: labels.buttonLabel,
      defaultPath: dirname(dataDir),
      properties: ['openDirectory', 'createDirectory', 'promptToCreate'] as Array<
        'openDirectory' | 'createDirectory' | 'promptToCreate'
      >,
    };
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    const chosen = result.canceled ? undefined : result.filePaths[0];
    if (!chosen) return null;
    // Use the chosen folder itself when it is empty, otherwise a "VoxMotion" folder inside it.
    const empty = !existsSync(chosen) || readdirSync(chosen).every((n) => n === '.DS_Store');
    return empty ? resolve(chosen) : join(resolve(chosen), DATA_FOLDER_NAME);
  });

  ipcMain.handle(IPC.moveDataFolder, async (event, target: unknown) => {
    if (typeof target !== 'string') return asError(new Error('Invalid target'));
    if (moveController) return asError(new Error('A move is already running'));
    if (renders.busy || libraryBusy || queue.hasWork() || batch.hasWork())
      return asError(new Error('A render or library operation is running'));
    const sender: WebContents = event.sender;
    const from = dataDir;
    const started = Date.now();
    moveController = new AbortController();
    let lastSent = 0;
    const onProgress = (progress: MoveProgress) => {
      const now = Date.now();
      if (now - lastSent < 80 && progress.phase === 'copy') return;
      lastSent = now;
      if (!sender.isDestroyed()) sender.send(IPC.dataMoveProgress, progress);
    };
    log().event({
      category: 'system',
      message: 'data folder move started',
      data: { from, to: target },
    });
    logs.detach();
    try {
      const result = await moveDataDirectory(from, target, {
        signal: moveController.signal,
        onProgress,
      });
      dataDir = resolve(target);
      location.set(dataDir);
      ensureDataLayout(dataDir);
      settings.relocate(dataDir);
      batch.relocate(batchFile());
      logs.attach(join(dataDir, 'logs'));
      log().event({
        category: 'system',
        message: 'data folder moved',
        data: { from, to: dataDir, files: result.files, bytes: result.bytes },
        durationMs: Date.now() - started,
      });
      return { ok: true, value: { dataDir, ...result } } satisfies IpcResult<unknown>;
    } catch (error) {
      logs.attach(join(dataDir, 'logs'));
      log().event({
        level: classifyError(error).kind === 'cancelled' ? 'info' : 'error',
        category: 'system',
        message: 'data folder move stopped',
        data: { from, to: target, error: classifyError(error) },
        durationMs: Date.now() - started,
      });
      return asError(error);
    } finally {
      moveController = null;
    }
  });

  ipcMain.handle(IPC.cancelDataMove, () => moveController?.abort());

  const withLibrary = async <T>(work: (store: LibraryStore, dir: string) => T | Promise<T>) => {
    if (moveController) throw new AppError('locationNotUsable', 'Data is being moved');
    const dir = dataDir;
    const store = new LibraryStore(dir);
    libraryBusy++;
    try {
      return await work(store, dir);
    } finally {
      store.close();
      libraryBusy--;
    }
  };
  const assetId = (id: unknown) => {
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1)
      throw new Error('Invalid asset ID');
    return id;
  };
  const libraryBinaries = () =>
    resolveRenderRuntime({
      packaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      projectRoot: app.getAppPath(),
    }).binariesDirectory;
  let activeImport: { id: string; sender: WebContents; controller: AbortController } | undefined;
  const importRequest = z.discriminatedUnion('type', [
    z.object({ type: z.literal('files') }),
    z.object({ type: z.literal('models') }),
    z.object({ type: z.literal('folder') }),
    z.object({ type: z.literal('package-in') }),
    z.object({ type: z.literal('package-out') }),
    z.object({ type: z.literal('approve'), decisions: z.unknown() }),
  ]);
  const runImport = async (
    sender: WebContents,
    key: unknown,
    options: unknown,
    request: z.output<typeof importRequest> | { type: 'drop'; paths: string[] },
  ) => {
    const id = z.uuid().parse(key);
    const preferences = z
      .object({ removeBackground: z.boolean().optional(), mockAi: z.boolean().optional() })
      .parse(options ?? {});
    const mock =
      preferences.mockAi && import.meta.env.DEV && process.env.VOXMOTION_MOCK === '1'
        ? (await import('./dev/recognitionMock')).MockProvider
        : undefined;
    if (preferences.mockAi && !mock)
      throw new Error('Mock recognition requires development mode and VOXMOTION_MOCK=1');
    const mockLabels = mock?.quote().amount === 0 ? mock.recognize() : undefined;
    if (activeImport) throw new Error('An import operation is already running');
    const controller = new AbortController();
    activeImport = { id, sender, controller };
    const cancel = () => controller.abort();
    sender.once('destroyed', cancel);
    try {
      return await withLibrary(async (store, dir) => {
        const binaries = libraryBinaries();
        const work = {
          signal: controller.signal,
          progress: (value: ImportProgress) => {
            if (!sender.isDestroyed()) sender.send(IPC.importProgress, { ...value, id });
          },
        };
        const thumbnail: Parameters<typeof stageImports>[2] = (file, kind, inspect) =>
          captureThumbnail(file, kind, dir, binaries, inspect, preferences.removeBackground);
        const recognition: NonNullable<Parameters<typeof stageImports>[4]> = {
          visual: async (pixels, categories, base) => {
            const tagged = await tagImageWithModel(dir, pixels, categories, base).catch(() => base);
            return segmentPhoto(dir, pixels, tagged).catch(() => tagged);
          },
          removeBackground: preferences.removeBackground,
          mockLabels,
          audio: async (file: string) => {
            const wav = await audioPreview(file, binaries, 24, 16000);
            const duration = await audioDuration(file, binaries).catch(
              () => readWavInfo(wav).durationSec,
            );
            const base = tagAudio(wav, duration);
            return tagAudioWithModel(dir, wav, base).catch(() => base);
          },
        };
        if (request.type === 'models')
          return {
            count: await downloadRecognitionModels(dir, work.signal, (done, total) =>
              work.progress({ done, total }),
            ),
            issues: [],
          };
        if (request.type === 'approve') {
          let assetIds: readonly number[] = [];
          const count = await approveImports(store, request.decisions, work, (ids) => {
            assetIds = ids;
          });
          return { count, issues: [], assetIds };
        }
        if (request.type === 'drop')
          return stageImports(store, request.paths, thumbnail, work, recognition);
        const parent = BrowserWindow.fromWebContents(sender);
        const zipFilter = [{ name: 'VoxMotion ZIP', extensions: ['zip'] }];
        if (request.type === 'package-out') {
          const options = { defaultPath: 'VoxMotion-Library.zip', filters: zipFilter };
          const saved = parent
            ? await dialog.showSaveDialog(parent, options)
            : await dialog.showSaveDialog(options);
          return {
            count: saved.filePath ? await exportLibraryPackage(store, saved.filePath, work) : 0,
            issues: [],
          };
        }
        const options: Electron.OpenDialogOptions = {
          properties:
            request.type === 'folder'
              ? ['openDirectory']
              : request.type === 'files'
                ? ['openFile', 'multiSelections']
                : ['openFile'],
          filters: request.type === 'package-in' ? zipFilter : undefined,
        };
        const picked = parent
          ? await dialog.showOpenDialog(parent, options)
          : await dialog.showOpenDialog(options);
        if (picked.canceled) return { count: 0, issues: [] };
        if (request.type === 'package-in')
          return {
            count: await importLibraryPackage(store, picked.filePaths[0]!, thumbnail, work),
            issues: [],
          };
        return stageImports(store, picked.filePaths, thumbnail, work, recognition);
      });
    } finally {
      sender.removeListener('destroyed', cancel);
      activeImport = undefined;
    }
  };
  ipcMain.handle(IPC.importRun, ({ sender }, key: unknown, input: unknown, options: unknown) =>
    runImport(sender, key, options, importRequest.parse(input)),
  );
  ipcMain.handle(IPC.importDrop, ({ sender }, key: unknown, paths: unknown, options: unknown) =>
    runImport(sender, key, options, {
      type: 'drop',
      paths: z.array(z.string().min(1).max(4096)).max(100000).parse(paths),
    }),
  );
  ipcMain.handle(IPC.importCancel, ({ sender }, id: unknown) => {
    if (activeImport && activeImport.sender === sender && activeImport.id === id)
      activeImport.controller.abort();
  });
  ipcMain.handle(IPC.importList, () => withLibrary(pendingImports));
  ipcMain.handle(IPC.importPreview, (_event, id: unknown, audio: unknown) =>
    withLibrary(async (store) => {
      const preview = stagedPreview(store, id);
      if (audio !== true) return readFileSync(preview.thumbnail).toString('base64');
      if (!isImportAudio(preview.item.edit.kind)) throw new Error('Staged asset is not audio');
      return (await audioPreview(preview.file, libraryBinaries())).toString('base64');
    }),
  );
  ipcMain.handle(IPC.libraryOverview, () => withLibrary((store) => store.overview()));
  ipcMain.handle(IPC.libraryChange, (_event, input: unknown) =>
    withLibrary((store) => store.change(input)),
  );
  ipcMain.handle(IPC.libraryProjects, (_event, id: unknown) =>
    withLibrary((store, dir) => {
      const asset = store.get(assetId(id));
      return ['projects', 'demo-projects'].flatMap((group) =>
        readdirSync(join(dir, group), { withFileTypes: true }).flatMap((entry) => {
          if (!entry.isDirectory()) return [];
          try {
            const project = JSON.parse(
              readFileSync(join(dir, group, entry.name, 'project.json'), 'utf8'),
            );
            if (!Array.isArray(project.assets)) return [];
            return project.assets.some(
              (ref: { libraryAssetId?: number }) => ref?.libraryAssetId === asset.id,
            )
              ? [typeof project.meta?.title === 'string' ? project.meta.title : entry.name]
              : [];
          } catch {
            return [];
          }
        }),
      );
    }),
  );
  ipcMain.handle(IPC.libraryCategories, () =>
    withLibrary((store) => {
      store.ensureFolders();
      return store.categories();
    }),
  );
  ipcMain.handle(IPC.librarySearch, (_event, input: unknown) =>
    withLibrary((store, dir) => {
      const query = libraryQuery.parse(input);
      const result = store.search(query);
      return !query.sort || query.sort === 'relevance'
        ? semanticSearch(store, dir, query, result)
        : result;
    }),
  );
  ipcMain.handle(IPC.libraryEditCategory, (_event, input: unknown) =>
    withLibrary((store) => store.editCategory(input)),
  );
  ipcMain.handle(IPC.libraryIndex, () => withLibrary((store) => indexLibraryFiles(store)));
  ipcMain.handle(IPC.libraryThumbnail, (_event, id: unknown) =>
    withLibrary((store) => {
      const asset = store.get(assetId(id));
      try {
        if (asset.thumbnail) return readFileSync(store.file(asset.thumbnail)).toString('base64');
      } catch {
        /* A deleted cache entry is regenerated. */
      }
      return makeThumbnail(store, asset.id, libraryBinaries());
    }),
  );
  ipcMain.handle(IPC.libraryPreview, (_event, id: unknown) =>
    withLibrary(async (store) => {
      const asset = store.get(assetId(id));
      if (!isImportAudio(asset.kind)) throw new Error('Asset is not audio');
      return (await audioPreview(store.file(asset.path), libraryBinaries())).toString('base64');
    }),
  );
  ipcMain.handle(IPC.libraryReview, (_event, id: unknown, review: unknown) =>
    withLibrary((store) => store.approve(assetId(id), review)),
  );
  ipcMain.handle(IPC.libraryModel, () => modelAvailable(dataDir));
  ipcMain.handle(IPC.libraryDownloadModel, () =>
    withLibrary((_store, dir) => downloadLibraryModel(dir)),
  );
  ipcMain.handle(IPC.pronunciationExport, (event, input: unknown) =>
    aiResult(async () => {
      const dictionary = pronunciationFile.parse({ version: 1, entries: input });
      const parent = BrowserWindow.fromWebContents(event.sender);
      const options = {
        defaultPath: 'pronunciation.json',
        filters: [{ name: 'JSON', extensions: ['json'] }],
      };
      const selected = parent
        ? await dialog.showSaveDialog(parent, options)
        : await dialog.showSaveDialog(options);
      if (!selected.filePath || selected.canceled) return false;
      try {
        writeFileSync(selected.filePath, JSON.stringify(dictionary, null, 2) + '\n', 'utf8');
      } catch {
        throw new ProviderError('storage');
      }
      return true;
    }),
  );
  ipcMain.handle(IPC.projectAction, (event, raw: unknown) =>
    aiResult(async () => {
      const action = projectAction.parse(raw);
      const root = dataDir;
      if (action.action === 'clean') {
        cleanProjectTrash(root);
        return null;
      }
      if ('file' in action) {
        const { area, folder } = projectLocation(root, action.file);
        if (isProjectBusy(action.file) || queue.hasWork(action.file))
          throw new ProviderError('staleScript');
        if (action.action === 'trash' || action.action === 'restore')
          return moveProject(root, action.file, action.action === 'restore');
        if (area === 'trash') throw new ProviderError('invalid');
        if (action.action === 'duplicate') {
          const file = copyProject(action.file, nextProjectFolder(root), true);
          revealable.add(file);
          return file;
        }
        const parent = BrowserWindow.fromWebContents(event.sender);
        const options = {
          properties: ['openDirectory', 'createDirectory'] as ['openDirectory', 'createDirectory'],
        };
        const picked = parent
          ? await dialog.showOpenDialog(parent, options)
          : await dialog.showOpenDialog(options);
        if (picked.canceled || !picked.filePaths[0]) return null;
        if (isProjectBusy(action.file) || dataDir !== root) throw new ProviderError('staleScript');
        const file = copyProject(action.file, join(picked.filePaths[0], folder + '-VoxMotion'));
        revealable.add(file);
        return file;
      }
      const parent = BrowserWindow.fromWebContents(event.sender);
      const options = { properties: ['openDirectory'] as ['openDirectory'] };
      const picked = parent
        ? await dialog.showOpenDialog(parent, options)
        : await dialog.showOpenDialog(options);
      if (picked.canceled || !picked.filePaths[0]) return null;
      if (dataDir !== root) throw new ProviderError('staleScript');
      const file = copyProject(
        join(picked.filePaths[0], 'project.json'),
        nextProjectFolder(root),
        true,
      );
      revealable.add(file);
      return file;
    }),
  );
  ipcMain.handle(IPC.scriptProjects, () =>
    aiResult(() => {
      const rows = scriptProjects(dataDir);
      for (const row of rows) revealable.add(row.file);
      return rows;
    }),
  );
  ipcMain.handle(IPC.scriptEdit, (event, path: unknown, input: unknown) =>
    aiResult(() =>
      withLibrary(async (_store, dir) => {
        const file = z.string().max(4096).parse(path);
        const command = editorCommand.parse(input);
        let recording: string | undefined;
        if (command.action === 'recording') {
          const parent = BrowserWindow.fromWebContents(event.sender);
          const options = {
            properties: ['openFile'] as ['openFile'],
            filters: [{ name: 'Audio', extensions: ['wav', 'mp3', 'm4a', 'aac', 'ogg', 'flac'] }],
          };
          const selected = parent
            ? await dialog.showOpenDialog(parent, options)
            : await dialog.showOpenDialog(options);
          if (!selected.canceled) recording = selected.filePaths[0];
        }
        const result = await editScript(
          dir,
          file,
          command,
          aiService(),
          settings.get().pronunciation,
          {
            library: _store,
            brands: settings.get().brands,
            social: settings.get().social,
            recording,
            binaries: libraryBinaries(),
            progress: (value) => {
              if (!event.sender.isDestroyed())
                event.sender.send(IPC.voiceProgress, { file, ...value });
            },
          },
        );
        revealable.add(file);
        if (result.kind === 'project' && result.project.output)
          revealable.add(result.project.output);
        return result;
      }),
    ),
  );
  ipcMain.handle(IPC.artwork, (_event, raw: unknown) =>
    aiResult(() =>
      withLibrary(async (store, dir) => {
        const cmd = z
          .object({
            action: z.enum(['list', 'quote', 'draw', 'select']),
            description: z.string().trim().min(1).max(1200).optional(),
            note: z.string().max(800).default(''),
            id: z.string().uuid().optional(),
            approvedUsd: z.number().nonnegative().optional(),
          })
          .parse(raw);
        const folder = join(dir, 'artwork-versions');
        mkdirSync(folder, { recursive: true });
        const versions = () =>
          readdirSync(folder)
            .filter((n) => n.endsWith('.json'))
            .sort()
            .map(
              (n) =>
                JSON.parse(readFileSync(join(folder, n), 'utf8')) as {
                  id: string;
                  description: string;
                  png: string;
                },
            );
        const thumbnail = (file: string, kind: Parameters<typeof captureThumbnail>[1]) =>
          captureThumbnail(file, kind, dir, libraryBinaries());
        if (cmd.action === 'select' && cmd.id) {
          const metadata = z
            .object({ description: z.string() })
            .parse(JSON.parse(readFileSync(join(folder, cmd.id + '.json'), 'utf8')));
          const staging = join(folder, randomUUID());
          mkdirSync(staging);
          try {
            const name =
              (metadata.description.match(/[\p{L}\p{N}]+/gu) ?? [])
                .slice(0, 8)
                .join('-')
                .slice(0, 70) || 'artwork';
            const selected = join(staging, name + '.svg');
            copyFileSync(join(folder, cmd.id + '.svg'), selected);
            const result = await stageImports(store, [selected], thumbnail, {
              signal: new AbortController().signal,
              progress: () => {},
            });
            if (!result.count) throw new ProviderError('invalid');
          } finally {
            rmSync(staging, { recursive: true, force: true });
          }
        }
        if (cmd.action === 'list' || cmd.action === 'select')
          return { usd: 0, versions: versions() };
        const ai = aiService();
        const route = ai.state().routes.grade;
        const vision = route
          ? (await ai.list(route.provider, 'models')).some((m) => m.id === route.model && m.image)
          : mockMode;
        const drawInput = 32000 + (cmd.id ? statSync(join(folder, cmd.id + '.svg')).size : 0);
        const usd =
          3 *
          (ai.quoteScript(drawInput, 6000, 'draw').usd +
            (vision ? ai.quoteScript(4000, 300, 'grade').usd : 0));
        if (cmd.action === 'quote') return { usd, versions: [] };
        if (cmd.approvedUsd === undefined || usd > cmd.approvedUsd || !cmd.description)
          throw new ProviderError('price');
        const examples: string[] = [];
        for (const item of store.search({ kinds: ['svg'], review: 'approved', limit: 100 }).items) {
          try {
            const path = store.file(item.path);
            if (statSync(path).size > 8000) continue;
            examples.push(cleanArtwork(readFileSync(path, 'utf8')));
          } catch {
            continue;
          }
          if (examples.length === 3) break;
        }
        for (const sample of [lighthouseExample, cameraExample])
          if (examples.length < 2) examples.push(cleanArtwork(sample));
        const previous = cmd.id ? readFileSync(join(folder, cmd.id + '.svg'), 'utf8') : '';
        const id = randomUUID(),
          file = join(folder, id + '.svg');
        try {
          const art = await drawArtwork(
            cmd.description,
            cmd.note,
            examples,
            async (prompt) =>
              (
                await ai.generateFor(
                  'draw',
                  {
                    prompt: prompt + (previous ? '\nPrevious version to revise:\n' + previous : ''),
                    maxTokens: 6000,
                  },
                  drawInput,
                  id,
                )
              ).text,
            async (svg) => {
              writeFileSync(file, svg);
              let coverage = 0;
              const png = await captureThumbnail(file, 'svg', dir, libraryBinaries(), (pixels) => {
                coverage =
                  pixels.rgba.filter((v, i) => i % 4 === 3 && v > 64).length / pixels.size ** 2;
              });
              return coverage >= 0.08 ? png.toString('base64') : '';
            },
            vision
              ? async (png) =>
                  gradeSchema.parse(
                    JSON.parse(
                      (
                        await ai.generateFor(
                          'grade',
                          {
                            prompt:
                              'ARTWORK_GRADE Rate visible detail, recognizable silhouette, layered light and shadow from 0 to 100. Return score and actionable feedback.',
                            schema: z.toJSONSchema(gradeSchema),
                            maxTokens: 300,
                            media: { mime: 'image/png', base64: png },
                          },
                          4000,
                          id,
                        )
                      ).text,
                    ),
                  )
              : undefined,
          );
          writeFileSync(
            join(folder, id + '.json'),
            JSON.stringify({
              id,
              png: art.png,
              description: cmd.description,
              note: cmd.note,
              parent: cmd.id,
              costUsd: ai
                .state()
                .history.filter((row) => row.artworkId === id)
                .reduce((sum, row) => sum + row.usd, 0),
            }),
          );
        } catch (e) {
          rmSync(file, { force: true });
          throw e;
        }
        return { usd, versions: versions() };
      }),
    ),
  );
  const batchFile = () => join(dataDir, mockMode ? 'batch-mock.json' : 'batch.json');
  const batch = new BatchQueue(batchFile(), {
    quoteScript: (input, topic) =>
      scriptQuote(aiService(), { ...input.common, topic }, settings.get().social).usd,
    remaining: () => aiService().remainingBudget(),
    checkVoice: ({ choice }) => {
      aiService().quoteSpeech(choice.provider, choice.model, 1);
    },
    run: (batch, item, scriptLimit, checkpoint) =>
      withLibrary(async (store, dir) => {
        const service = aiService();
        const preferences = settings.get();
        const identity = { id: item.id, createdAt: batch.createdAt };
        const file = scriptDraftPath(dir, mockMode, item.id, batch.createdAt);
        const receiptFile = join(dir, 'cache', `batch-${item.id}.json`);
        if (!existsSync(file)) {
          type Receipt = { key: string; text: string; usd: number };
          const receipts: Receipt[] = existsSync(receiptFile)
            ? JSON.parse(readFileSync(receiptFile, 'utf8'))
            : [];
          let cursor = 0;
          item.actualUsd = item.scriptUsd = receipts.reduce((sum, receipt) => sum + receipt.usd, 0);
          const result = await generateScript(
            { ...batch.input.common, topic: item.topic },
            store,
            {
              generateFor: async (job, request, tokens, artworkId) => {
                const key = createHash('sha256')
                  .update(JSON.stringify([cursor++, job, request]))
                  .digest('hex');
                const previous = receipts.find((receipt) => receipt.key === key);
                if (previous) return { text: previous.text, usage: {} };
                const estimate = service.quoteScript(tokens, request.maxTokens, job).usd;
                if (estimate + item.scriptUsd > scriptLimit + 1e-9)
                  throw new ProviderError('price');
                let charged = 0;
                const response = await service.generateFor(
                  job,
                  request,
                  tokens,
                  artworkId,
                  (usd) => {
                    charged = usd;
                  },
                );
                receipts.push({ key, text: response.text, usd: charged });
                item.actualUsd = item.scriptUsd += charged;
                atomicProjectFile(receiptFile, receipts);
                checkpoint();
                return response;
              },
            },
            preferences.social,
          );
          saveScriptDraft(
            dir,
            store,
            result,
            mockMode,
            preferences.brands,
            item.scriptUsd,
            identity,
          );
        }
        rmSync(receiptFile, { force: true });
        item.file = file;
        checkpoint();
        const voice = batch.input.autoVoice;
        if (!voice) return;
        const run = (command: z.infer<typeof editorCommand>) =>
          editScript(dir, file, command, service, preferences.pronunciation, {
            library: store,
            binaries: libraryBinaries(),
          });
        try {
          const current = await run({ action: 'open' });
          if (current.kind !== 'project') throw new ProviderError('response');
          const approved = current.project.approved
            ? current
            : await run({ action: 'approve', revision: current.project.revision });
          if (approved.kind !== 'project') throw new ProviderError('response');
          const spent = (readProjectBackup(file).project.meta.costUsd ?? 0) - item.scriptUsd;
          const result = await run({
            action: 'voice',
            revision: approved.project.revision,
            voice: voice.choice,
            approvedUsd: Math.max(0, voice.maxUsdPerVideo - spent),
          });
          if (result.kind !== 'project') throw new ProviderError('response');
          if (result.voiceError) throw new ProviderError(result.voiceError);
          if (!result.project.scenes.every((scene) => scene.voiceReady))
            throw new ProviderError('response');
        } finally {
          item.actualUsd = readProjectBackup(file).project.meta.costUsd ?? item.scriptUsd;
        }
      }),
  });
  function launchBatch(work: Promise<void>) {
    void work.catch((error) => log().error('Batch queue could not checkpoint', error));
  }
  ipcMain.handle(IPC.batch, (event, raw: unknown) =>
    aiResult<BatchReply>(async () => {
      const command = batchCommand.parse(raw);
      if (command.action === 'import') {
        const parent = BrowserWindow.fromWebContents(event.sender);
        const options = {
          properties: ['openFile'] as ['openFile'],
          filters: [{ name: 'CSV / Excel', extensions: ['csv', 'xlsx'] }],
        };
        const selection = parent
          ? await dialog.showOpenDialog(parent, options)
          : await dialog.showOpenDialog(options);
        return {
          kind: 'topics',
          topics: selection.filePaths[0] ? await readBatchTopics(selection.filePaths[0]) : null,
        };
      }
      if (command.action === 'quote') return { kind: 'quote', quote: batch.quote(command.input) };
      if (moveController && command.action !== 'list') throw new ProviderError('storage');
      if (command.action === 'start') launchBatch(batch.start(command.input, command.approvedUsd));
      if (command.action === 'resume') launchBatch(batch.resume());
      const state = batch.state();
      return {
        kind: 'state',
        batch: state && {
          ...state,
          items: state.items.map((item) => ({
            ...item,
            file: item.file
              ? scriptDraftPath(dataDir, mockMode, item.id, state.createdAt)
              : undefined,
          })),
        },
      };
    }),
  );
  launchBatch(batch.restart());
  ipcMain.handle(IPC.scriptQuote, (_event, input: unknown) =>
    aiResult(() => scriptQuote(aiService(), input, settings.get().social)),
  );
  ipcMain.handle(IPC.scriptRun, (_event, input: unknown, approvedUsd: unknown) =>
    aiResult(() =>
      withLibrary(async (store, dir) => {
        if (
          scriptQuote(aiService(), input, settings.get().social).usd >
          z.number().nonnegative().parse(approvedUsd)
        )
          throw new ProviderError('price');
        let costUsd = 0;
        const service = aiService();
        const result = await generateScript(
          input,
          store,
          {
            generateFor: (job, request, tokens, artworkId) =>
              service.generateFor(job, request, tokens, artworkId, (usd) => {
                costUsd += usd;
              }),
          },
          settings.get().social,
        );
        const saved = saveScriptDraft(dir, store, result, mockMode, settings.get().brands, costUsd);
        revealable.add(saved.projectFile);
        return saved;
      }),
    ),
  );
  ipcMain.handle(IPC.librarySummary, (_event, limit: unknown) =>
    withLibrary((store) =>
      store.summary(typeof limit === 'number' && Number.isFinite(limit) ? limit : undefined),
    ),
  );
  ipcMain.handle(IPC.libraryCandidates, (_event, input: unknown) =>
    withLibrary((store, dir) => {
      const query = {
        ...libraryQuery.parse(input),
        review: 'approved' as const,
        limit: 12,
        offset: 0,
      };
      return semanticSearch(store, dir, query, store.candidates(query));
    }),
  );

  ipcMain.handle(IPC.typographyList, () => listTypography(dataDir));
  ipcMain.handle(IPC.typographyFont, (_event, id: unknown) => readFont(dataDir, id));
  ipcMain.handle(IPC.typographySave, (_event, id: unknown, style: unknown) => {
    if (moveController) throw new AppError('locationNotUsable', 'Data is being moved');
    return saveTextStyle(dataDir, id, style);
  });
  ipcMain.handle(IPC.typographyImport, async (_event, folder: unknown, title: unknown) => {
    const selection = await dialog.showOpenDialog({
      title: typeof title === 'string' ? title.slice(0, 120) : undefined,
      properties: folder === true ? ['openDirectory'] : ['openFile', 'multiSelections'],
      filters: folder === true ? undefined : [{ name: 'Fonts', extensions: [...FONT_EXTENSIONS] }],
    });
    if (selection.canceled) return { imported: [], skipped: 0, rejected: [] };
    if (moveController) throw new AppError('locationNotUsable', 'Data is being moved');
    const files =
      folder === true
        ? selection.filePaths.flatMap((path) =>
            readdirSync(path, { recursive: true, withFileTypes: true })
              .filter(
                (entry) =>
                  entry.isFile() &&
                  FONT_EXTENSIONS.some((ext) => extname(entry.name).toLowerCase() === '.' + ext),
              )
              .map((entry) => join(entry.parentPath, entry.name)),
          )
        : selection.filePaths;
    return importFonts(dataDir, files);
  });

  ipcMain.handle(IPC.pickFlowImages, () =>
    aiResult(async () => {
      const picked = await dialog.showOpenDialog({
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'PNG / JPEG', extensions: ['png', 'jpg', 'jpeg'] }],
      });
      if (picked.canceled) return [];
      if (picked.filePaths.length > 40) throw new ProviderError('invalid');
      const cache = join(dataDir, 'cache', 'brief-images');
      mkdirSync(cache, { recursive: true });
      return picked.filePaths.map((path) => {
        if (statSync(path).size > 32_000_000) throw new ProviderError('invalid');
        const image = nativeImage.createFromPath(path);
        if (image.isEmpty()) throw new ProviderError('invalid');
        const { width, height } = image.getSize();
        const scaled =
          Math.max(width, height) > 1920
            ? image.resize(width >= height ? { width: 1920 } : { height: 1920 })
            : image;
        const png = scaled.toPNG();
        const id = createHash('sha256').update(png).digest('hex');
        writeFileSync(join(cache, id + '.png'), png);
        return { id, name: basename(path).slice(0, 200) };
      });
    }),
  );
  const qaInFlight = new Map<string, Promise<QaIssue[]>>();
  const qa = (file: string, snapshot?: Project) =>
    withLibrary(async (store, dir) => {
      if (projectLocation(dir, file).area === 'trash') throw new ProviderError('invalid');
      const project = snapshot ?? readProjectBackup(file).project;
      const key = JSON.stringify([file, project.meta.updatedAt]);
      const existing = qaInFlight.get(key);
      if (existing) return existing;
      const scan = (async () => {
        const { inspect, audio } = await qaMedia(
          project,
          dirname(file),
          (id, asset) => {
            try {
              const local = store.get(id);
              // A project package can arrive on a machine that assigned the same ID to another asset.
              return local.name === asset.name && local.source === asset.source
                ? local.review
                : undefined;
            } catch {
              return undefined;
            }
          },
          libraryBinaries(),
        );
        return scanProjectQa(project, inspect, audio);
      })();
      qaInFlight.set(key, scan);
      try {
        return await scan;
      } finally {
        qaInFlight.delete(key);
      }
    });
  ipcMain.handle(IPC.projectQa, async (_event, raw: unknown) => {
    try {
      return { ok: true, value: await qa(z.string().max(4096).parse(raw)) };
    } catch (error) {
      return asError(error);
    }
  });
  async function requireQa(file: string, project: Project) {
    if ((await qa(file, project)).some(({ level }) => level === 'block'))
      throw new ProviderError('qaBlocked');
  }
  const queue = new ExportQueue(async (entry, signal, progress) => {
    await renders.renderQueued(
      entry.file,
      entry.row.output,
      entry.preset,
      entry.overwrite,
      signal,
      (update) => progress(update.progress),
      entry.snapshot,
      !!settings.get().social?.enabled,
    );
    revealable.add(entry.row.output);
    if (Notification.isSupported())
      new Notification({
        title: 'VoxMotion',
        body: entry.row.project + ' · ' + entry.row.preset,
      }).show();
  });
  if (app.isPackaged && !mockMode)
    scheduleReleaseUpdates(
      () => renders.busy || queue.hasWork() || batch.hasWork() || libraryBusy > 0,
      () => (settings.get().language ?? systemLanguage()) === 'vi',
    );
  ipcMain.handle(IPC.exportQueue, (event, raw: unknown) =>
    aiResult(async () => {
      const command = queueCommand.parse(raw);
      if (command.action === 'directory') {
        const window = BrowserWindow.fromWebContents(event.sender);
        const options = {
          properties: ['openDirectory', 'createDirectory'] as ['openDirectory', 'createDirectory'],
        };
        const picked = window
          ? await dialog.showOpenDialog(window, options)
          : await dialog.showOpenDialog(options);
        return { ...queue.state(), directory: picked.filePaths[0] };
      }
      if (command.action === 'add' || command.action === 'plan') {
        const plan: { requested: string; output: string; collision: boolean }[] = [];
        const reserved = queue.reserved();
        let snapshot: Parameters<ExportQueue['add']>[5];
        await withApprovedCut(
          dataDir,
          command.file,
          settings.get().pronunciation,
          async (project) => {
            if (command.action === 'add') await requireQa(command.file, project);
            snapshot = project;
            const date = command.timestamp ? new Date(command.timestamp) : new Date();
            for (const [version, preset] of command.presets.entries()) {
              const folder =
                command.directory || preset.directory || join(dirname(command.file), 'exports');
              if (!isAbsolute(folder)) throw new ProviderError('invalid');
              const name = exportStem(
                command.template,
                project.meta.title,
                preset,
                date,
                version + 1,
              );
              const overwrite = command.collision === 'overwrite';
              const output = queueDestination(folder, name, preset.format, overwrite, reserved);
              const requested = join(
                folder,
                name + (preset.format === 'png' ? '' : '.' + preset.format),
              );
              plan.push({
                requested,
                output,
                collision: exportArtifacts(
                  requested,
                  preset.format,
                  preset.subtitles === 'sidecar',
                ).some((path) => reserved.has(path) || existsSync(path)),
              });
              for (const artifact of exportArtifacts(
                output,
                preset.format,
                preset.subtitles === 'sidecar',
              ))
                reserved.add(artifact);
            }
          },
        );
        if (command.action === 'plan') return { ...queue.state(), plan };
        for (const [index, item] of plan.entries())
          queue.add(
            command.file,
            snapshot!.meta.title,
            command.presets[index]!,
            item.output,
            command.collision === 'overwrite',
            snapshot,
          );
        queue.pump();
      } else if (command.action === 'concurrency') {
        queue.concurrency = command.count;
        queue.pump();
      } else if ('id' in command) queue.control(command.action, command.id);
      return queue.state();
    }),
  );
  ipcMain.handle(IPC.renderScript, async (_event, raw: unknown) => {
    try {
      const file = z.string().max(4096).parse(raw);
      const result = await withApprovedCut(
        dataDir,
        file,
        settings.get().pronunciation,
        async (project) => {
          await requireQa(file, project);
          return renders.renderDemo(project.settings.format, settings.get(), {
            dir: dirname(file),
            projectFile: file,
            project,
          });
        },
      );
      if (result.ok) revealable.add(result.value.output);
      return result;
    } catch (error) {
      if (error instanceof ProviderError && error.code === 'qaBlocked')
        return asError(new AppError('unsupportedFormat', 'Project QA blocked export'));
      return asError(error);
    }
  });
  ipcMain.handle(IPC.renderDemo, async (_event, format: unknown) => {
    if (!VIDEO_FORMAT_IDS.includes(format as VideoFormat))
      return asError(new Error('Unknown format'));
    const result = await renders.renderDemo(format as VideoFormat, settings.get());
    if (result.ok) revealable.add(result.value.output);
    return result;
  });

  ipcMain.handle(IPC.cancelRender, () => renders.cancel());

  ipcMain.on(IPC.logWrite, (_event, input: unknown) => {
    // Validation and redaction happen inside the logger.
    log().event(input as never);
  });

  ipcMain.handle(IPC.logQuery, (_event, query: unknown) => logs.query(sanitizeQuery(query)));
  ipcMain.handle(IPC.logProjects, () => logs.projects());
  ipcMain.handle(IPC.logClear, (_event, before: unknown) => {
    const deleted = logs.clear(typeof before === 'string' ? before : undefined);
    log().event({ category: 'action', message: 'logs cleared', data: { before, deleted } });
    return deleted;
  });

  ipcMain.handle(
    IPC.logExport,
    async (event, query: unknown, format: unknown, rawLabels: unknown) => {
      try {
        const fmt: ExportFormat = format === 'txt' ? 'txt' : 'jsonl';
        const labels = labelsOf(rawLabels);
        const win = BrowserWindow.fromWebContents(event.sender);
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        const options = {
          title: labels.title,
          buttonLabel: labels.buttonLabel,
          defaultPath: join(
            app.getPath('documents'),
            `${labels.defaultName ?? 'voxmotion-log'}-${stamp}.${fmt}`,
          ),
          filters: [{ name: labels.filters?.[fmt] ?? fmt, extensions: [fmt] }],
        };
        const result = win
          ? await dialog.showSaveDialog(win, options)
          : await dialog.showSaveDialog(options);
        if (result.canceled || !result.filePath) return { ok: true, value: null };
        const count = logs.export(result.filePath, sanitizeQuery(query), fmt);
        revealable.add(result.filePath);
        log().event({ category: 'action', message: 'logs exported', data: { count, format: fmt } });
        return { ok: true, value: { path: result.filePath, count } };
      } catch (error) {
        return asError(error);
      }
    },
  );
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  void app.whenReady().then(async () => {
    const mock =
      import.meta.env.DEV && mockMode
        ? (await import('./dev/providerMock')).mockAdapters
        : undefined;
    openDataFolder();
    logs = new LogService(join(dataDir, 'logs'), {
      extraSinks: app.isPackaged ? [] : [consoleSink],
      onEvent: notifyLogsChanged,
    });
    try {
      ai = new AiService(
        join(app.getPath('userData'), mockMode ? 'ai-mock.json' : 'ai.json'),
        {
          available: () =>
            safeStorage.isEncryptionAvailable() &&
            (process.platform !== 'linux' ||
              safeStorage.getSelectedStorageBackend() !== 'basic_text'),
          encrypt: (key) => safeStorage.encryptString(key),
          decrypt: (value) => safeStorage.decryptString(value),
        },
        mock,
        fetch,
        (entry) => log().event(entry),
      );
    } catch {
      log().warn('AI settings could not be opened');
    }
    process.on('uncaughtException', (error) => log().error('uncaught exception', error));
    process.on('unhandledRejection', (reason) => log().error('unhandled rejection', reason));

    settings = new SettingsStore(dataDir);
    renders = new RenderService({
      dataDir: () => dataDir,
      runtime: () =>
        resolveRenderRuntime({
          packaged: app.isPackaged,
          resourcesPath: process.resourcesPath,
          projectRoot: join(__dirname, '..', '..'),
        }),
      workerPath: join(__dirname, 'renderWorker.js'),
      mockMode,
      log: log(),
      onProgress: (progress) => {
        for (const win of BrowserWindow.getAllWindows())
          win.webContents.send(IPC.renderProgress, progress);
      },
    });
    nativeTheme.themeSource = settings.get().theme;
    registerIpc();
    createWindow();
    log().info('app started', {
      version: __VOXMOTION_VERSION__,
      platform: process.platform,
      packaged: app.isPackaged,
    });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('will-quit', () => {
    renders?.cancel();
    log().info('app closed');
    logs.close();
  });
}
