import { copyFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  BrowserWindow,
  app,
  clipboard,
  dialog,
  ipcMain,
  nativeTheme,
  shell,
  type WebContents,
} from 'electron';
import {
  APP_NAME,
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

// VOXMOTION_HOME gives tests (and power users) a separate profile and default data folder.
const home = process.env.VOXMOTION_HOME;
if (home) app.setPath('userData', join(home, 'profile'));

app.setName(APP_NAME);

let mainWindow: BrowserWindow | null = null;
let location: DataLocation;
let dataDir: string;
let settings: SettingsStore;
let logs: LogService;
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
  ipcMain.handle(IPC.getBootstrap, (): BootstrapInfo => ({
    settings: settings.get(),
    systemLanguage: systemLanguage(),
    platform: platform(),
    appVersion: __VOXMOTION_VERSION__,
  }));

  ipcMain.handle(IPC.updateSettings, (_event, patch: unknown) => {
    const next = settings.update(patch);
    nativeTheme.themeSource = next.theme;
    log().event({ category: 'action', message: 'settings updated', data: patch });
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
    if (renders.busy) return asError(new Error('A render is running; wait for it to finish'));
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

  ipcMain.handle(IPC.renderDemo, async (_event, format: unknown) => {
    if (!VIDEO_FORMAT_IDS.includes(format as VideoFormat))
      return asError(new Error('Unknown format'));
    const result = await renders.renderDemo(format as VideoFormat);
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

  void app.whenReady().then(() => {
    openDataFolder();
    logs = new LogService(join(dataDir, 'logs'), {
      extraSinks: app.isPackaged ? [] : [consoleSink],
      onEvent: notifyLogsChanged,
    });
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
