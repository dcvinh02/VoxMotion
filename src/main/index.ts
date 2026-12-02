import lighthouseExample from '../library/artwork-examples/lighthouse.svg?raw';
import cameraExample from '../library/artwork-examples/camera.svg?raw';
import { createHash, randomUUID } from 'node:crypto';
import { cleanArtwork, drawArtwork, gradeSchema } from './artwork';
import { audioDuration, audioPreview } from '../audio/decode';
import { editorCommand, type VoiceChoice } from '@core/project/scriptEditor';
import { pronunciationFile } from '../core/speech/pronunciation';
import { deleteScriptProject, editScript, withApprovedCut, scriptProjects } from './scriptEditor';
import {
  VIENEU_MODEL_ID,
  VIENEU_PROVIDER_ID,
  VIENEU_VOICES,
  type VieNeuProgress,
} from '../core/speech/vieneu';
import { installVieNeu, uninstallVieNeu, vieneuStatus } from './vieneuTts';
import { PNG } from 'pngjs';
import { generateScript, saveScriptDraft, scriptQuote } from './scriptDraft';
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
import { basename, dirname, extname, join, resolve } from 'node:path';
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
import {
  clearBrandIntro,
  clearBrandLogo,
  getBrandState,
  saveBrandIntroFile,
  saveBrandLogoPng,
  updateBrandSettings,
} from './brandStore';
import {
  generateProjectPosts,
  loadProjectPosts,
  quoteProjectPosts,
  saveProjectPosts,
} from './postsService';
import { BRAND_INTRO_EXTENSIONS, BRAND_LOGO_EXTENSIONS } from '@core/brand';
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

function appIcon() {
  if (app.isPackaged) return undefined;
  const path = join(__dirname, '..', '..', 'build', 'icon.png');
  if (!existsSync(path)) return undefined;
  const img = nativeImage.createFromPath(path);
  return img.isEmpty() ? undefined : img;
}

function createWindow(): void {
  const icon = appIcon();
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: APP_NAME,
    ...(icon ? { icon } : {}),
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

const studioWindows = new Map<string, BrowserWindow>();
let vieneuController: AbortController | null = null;

function openStudioWindow(file: string): boolean {
  const existing = studioWindows.get(file);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.focus();
    return true;
  }
  const icon = appIcon();
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: `${APP_NAME} Studio`,
    ...(icon ? { icon } : {}),
    show: false,
    backgroundColor: WINDOW_BACKGROUND[resolvedTheme()],
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 14, y: 14 } }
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
  studioWindows.set(file, win);
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    studioWindows.delete(file);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.ELECTRON_RENDERER_URL;
    if (devUrl && url.startsWith(devUrl)) return;
    if (url.startsWith('file://')) return;
    event.preventDefault();
  });
  const hash = `/studio?file=${encodeURIComponent(file)}`;
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && devUrl) {
    void win.loadURL(`${devUrl}#${hash}`);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), { hash });
  }
  return true;
}

function buildTtsFallbacks(language: string): VoiceChoice[] {
  const priority = settings.get().ttsPriority;
  const aiState = ai ? ai.state() : undefined;
  const providers = aiState?.providers ?? [];
  const installedVieNeu = vieneuStatus(dataDir).installed;
  const out: VoiceChoice[] = [];
  for (const source of priority) {
    if (source === 'vieneu' && installedVieNeu) {
      out.push({
        provider: VIENEU_PROVIDER_ID,
        model: VIENEU_MODEL_ID,
        voice: VIENEU_VOICES[0]!.id,
        language,
      });
    } else if (source === 'cloud') {
      for (const p of providers) {
        if (!p.hasKey) continue;
        if (p.vendor === 'openai') {
          out.push({ provider: p.id, model: 'tts-1', voice: 'alloy', language });
        } else if (p.vendor === 'elevenlabs') {
          out.push({
            provider: p.id,
            model: 'eleven_multilingual_v2',
            voice: 'SAz9YHcvj6GT2YYXdXww',
            language,
          });
        } else if (p.vendor === 'google') {
          out.push({
            provider: p.id,
            model: 'standard',
            voice: language.startsWith('vi') ? 'vi-VN-Standard-A' : 'en-US-Standard-C',
            language,
          });
        }
      }
    } else if (source === 'local') {
      for (const p of providers) {
        if (p.vendor === 'local' && p.endpoint) {
          out.push({ provider: p.id, model: 'local', voice: 'default', language });
        }
      }
    }
  }
  return out;
}

function softBorderCutout(pngBuf: Buffer): Buffer {
  try {
    const png = PNG.sync.read(pngBuf);
    const { width, height, data } = png;
    const total = width * height;
    if (!total) return pngBuf;
    let transparent = 0;
    const step = Math.max(1, Math.floor(total / 2048));
    for (let i = 0; i < total; i += step) {
      if ((data[i * 4 + 3] ?? 255) < 128) transparent++;
    }
    if (transparent / Math.max(1, Math.ceil(total / step)) >= 0.08) return pngBuf;
    // Sample 4 corners to estimate solid backdrop color, then flood-fill from edges.
    const corners = [
      0,
      (width - 1) * 4,
      (height - 1) * width * 4,
      ((height - 1) * width + (width - 1)) * 4,
    ];
    let br = 0,
      bg = 0,
      bb = 0;
    for (const o of corners) {
      br += data[o] ?? 255;
      bg += data[o + 1] ?? 255;
      bb += data[o + 2] ?? 255;
    }
    br /= 4;
    bg /= 4;
    bb /= 4;
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0,
      tail = 0;
    const closeToBg = (idx: number) => {
      const o = idx * 4;
      const dr = (data[o] ?? 0) - br;
      const dg = (data[o + 1] ?? 0) - bg;
      const db = (data[o + 2] ?? 0) - bb;
      return dr * dr + dg * dg + db * db < 42 * 42;
    };
    const seed = (x: number, y: number) => {
      const idx = y * width + x;
      if (!visited[idx] && closeToBg(idx)) {
        visited[idx] = 1;
        queue[tail++] = idx;
      }
    };
    for (let x = 0; x < width; x++) {
      seed(x, 0);
      seed(x, height - 1);
    }
    for (let y = 0; y < height; y++) {
      seed(0, y);
      seed(width - 1, y);
    }
    while (head < tail) {
      const idx = queue[head++]!;
      data[idx * 4 + 3] = 0;
      const x = idx % width;
      const y = (idx - x) / width;
      if (x > 0) seed(x - 1, y);
      if (x + 1 < width) seed(x + 1, y);
      if (y > 0) seed(x, y - 1);
      if (y + 1 < height) seed(x, y + 1);
    }
    return PNG.sync.write(png);
  } catch {
    return pngBuf;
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
    if (renders.busy || libraryBusy)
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
        if (request.type === 'approve')
          return { count: await approveImports(store, request.decisions, work), issues: [] };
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
  ipcMain.handle(IPC.vieneuStatus, () => vieneuStatus(dataDir));
  ipcMain.handle(IPC.vieneuInstall, async (event) => {
    if (vieneuController) return asError(new AppError('unknown', 'Already installing'));
    vieneuController = new AbortController();
    const sender = event.sender;
    const onProgress = (progress: VieNeuProgress) => {
      if (!sender.isDestroyed()) sender.send(IPC.vieneuProgress, progress);
    };
    try {
      const status = await installVieNeu(dataDir, {
        signal: vieneuController.signal,
        onProgress,
      });
      log().info('VieNeu-TTS installed', { version: status.version });
      return { ok: true, value: status };
    } catch (error) {
      log().warn('VieNeu-TTS installation failed', { error: String(error) });
      return asError(error);
    } finally {
      vieneuController = null;
    }
  });
  ipcMain.handle(IPC.vieneuCancel, () => {
    vieneuController?.abort();
  });
  ipcMain.handle(IPC.vieneuUninstall, () => {
    const status = uninstallVieNeu(dataDir);
    log().info('VieNeu-TTS uninstalled');
    return status;
  });
  ipcMain.handle(IPC.scriptProjects, () => aiResult(() => scriptProjects(dataDir)));
  ipcMain.handle(IPC.scriptDelete, (_event, path: unknown) =>
    aiResult(() => {
      const file = z.string().max(4096).parse(path);
      const win = studioWindows.get(file);
      if (win && !win.isDestroyed()) win.close();
      deleteScriptProject(dataDir, file);
      return true;
    }),
  );
  ipcMain.handle(IPC.openStudio, (_event, path: unknown) =>
    aiResult(() => {
      const file = z.string().max(4096).parse(path);
      if (!scriptProjects(dataDir).some((p) => p.file === file)) throw new ProviderError('invalid');
      return openStudioWindow(file);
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
        const voiceLang =
          command.action === 'voice' ||
          command.action === 'preview' ||
          command.action === 'voiceQuote'
            ? command.voice.language
            : 'vi-VN';
        const autoFallbacks =
          (command.action === 'voice' ||
            command.action === 'preview' ||
            command.action === 'voiceQuote') &&
          command.voice.provider === 'auto'
            ? buildTtsFallbacks(voiceLang)
            : undefined;
        const result = await editScript(
          dir,
          file,
          command,
          aiService(),
          settings.get().pronunciation,
          {
            library: _store,
            recording,
            binaries: libraryBinaries(),
            ttsFallbacks: autoFallbacks,
            log: (entry) => log().event(entry),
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
            mode: z.enum(['svg', 'raster']).default('svg'),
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
                  mode?: 'svg' | 'raster';
                },
            );
        const thumbnail = (file: string, kind: Parameters<typeof captureThumbnail>[1]) =>
          captureThumbnail(file, kind, dir, libraryBinaries());
        if (cmd.action === 'select' && cmd.id) {
          const metadata = z
            .object({
              description: z.string(),
              mode: z.enum(['svg', 'raster']).optional(),
            })
            .parse(JSON.parse(readFileSync(join(folder, cmd.id + '.json'), 'utf8')));
          const staging = join(folder, randomUUID());
          mkdirSync(staging);
          try {
            const name =
              (metadata.description.match(/[\p{L}\p{N}]+/gu) ?? [])
                .slice(0, 8)
                .join('-')
                .slice(0, 70) || 'artwork';
            const ext = metadata.mode === 'raster' ? '.png' : '.svg';
            const selected = join(staging, name + ext);
            copyFileSync(join(folder, cmd.id + ext), selected);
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
        if (cmd.mode === 'raster') {
          const usd = ai.quoteScript(1000, 4000, 'draw').usd;
          if (cmd.action === 'quote') return { usd, versions: [] };
          if (cmd.approvedUsd === undefined || usd > cmd.approvedUsd || !cmd.description)
            throw new ProviderError('price');
          const id = randomUUID();
          const pngFile = join(folder, id + '.png');
          try {
            const prompt = [
              'Flat-lit Vox editorial paper cut-out illustration:',
              cmd.description,
              cmd.note ? `Style/revision note: ${cmd.note}` : '',
              'Crisp layered matte paper craft, warm vintage editorial palette, single isolated centered subject with generous margin, transparent background, no text, no watermark.',
            ]
              .filter(Boolean)
              .join(' ');
            const generated = await ai.generateImageFor(prompt, id, '1024x1024');
            const cutout = softBorderCutout(generated.png);
            writeFileSync(pngFile, cutout);
            const thumb = await captureThumbnail(pngFile, 'image', dir, libraryBinaries());
            writeFileSync(
              join(folder, id + '.json'),
              JSON.stringify({
                id,
                png: thumb.toString('base64'),
                description: cmd.description,
                note: cmd.note,
                parent: cmd.id,
                mode: 'raster',
                costUsd: ai
                  .state()
                  .history.filter((row) => row.artworkId === id)
                  .reduce((sum, row) => sum + row.usd, 0),
              }),
            );
          } catch (e) {
            rmSync(pngFile, { force: true });
            throw e;
          }
          return { usd, versions: versions() };
        }
        const route = ai.state().routes.grade;
        const vision = route
          ? (await ai.list(route.provider, 'models')).some(
              (m) => m.id === route.model && m.image !== false,
            )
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
                              'ARTWORK_GRADE Strictly rate this editorial cut-paper illustration from 0 to 100 on: (1) immediately recognizable object silhouette without labels, (2) layered light/shadow paper depth, (3) fine crafted detail (score below 65 if it looks like crude abstract blocks, floating squares, or a bare triangle). Return score and specific actionable feedback.',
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
  let activeScriptAbort: AbortController | null = null;
  ipcMain.handle(IPC.scriptQuote, (_event, input: unknown) =>
    aiResult(() => scriptQuote(aiService(), input)),
  );
  ipcMain.handle(IPC.scriptCancel, () => {
    activeScriptAbort?.abort();
  });
  ipcMain.handle(IPC.scriptRun, (_event, input: unknown, approvedUsd: unknown) =>
    aiResult(() =>
      withLibrary(async (store, dir) => {
        if (scriptQuote(aiService(), input).usd > z.number().nonnegative().parse(approvedUsd))
          throw new ProviderError('price');
        activeScriptAbort?.abort();
        const controller = new AbortController();
        activeScriptAbort = controller;
        try {
          const result = await generateScript(input, store, aiService(), controller.signal);
          if (controller.signal.aborted) throw new ProviderError('cancelled');
          const saved = saveScriptDraft(dir, store, result, mockMode);
          revealable.add(saved.projectFile);
          return saved;
        } finally {
          if (activeScriptAbort === controller) activeScriptAbort = null;
        }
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
  ipcMain.handle(IPC.renderScript, async (_event, raw: unknown) => {
    try {
      const file = z.string().max(4096).parse(raw);
      const result = await withApprovedCut(dataDir, file, settings.get().pronunciation, (project) =>
        renders.renderDemo(project.settings.format, settings.get(), {
          dir: dirname(file),
          projectFile: file,
          project,
        }),
      );
      if (result.ok) revealable.add(result.value.output);
      return result;
    } catch (error) {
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

  async function rasterizeImageToPng(
    filePath: string,
    maxEdge: number,
  ): Promise<{ png: Buffer; width: number; height: number }> {
    const ext = extname(filePath).toLowerCase();
    if (ext === '.svg') {
      const svgBase64 = readFileSync(filePath).toString('base64');
      const win = new BrowserWindow({
        show: false,
        width: maxEdge,
        height: maxEdge,
        transparent: true,
        frame: false,
        useContentSize: true,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      try {
        const html = `<!doctype html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden;"><img id="i" src="data:image/svg+xml;base64,${svgBase64}" style="max-width:${maxEdge}px;max-height:${maxEdge}px;display:block;"/></body></html>`;
        await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
        const box = (await win.webContents.executeJavaScript(
          `new Promise((resolve) => {
            const img = document.getElementById('i');
            const done = () => {
              const r = img.getBoundingClientRect();
              resolve({ w: Math.max(1, Math.round(r.width)), h: Math.max(1, Math.round(r.height)) });
            };
            if (img.complete && img.naturalWidth > 0) done();
            else { img.onload = done; img.onerror = () => resolve({ w: 0, h: 0 }); }
          })`,
        )) as { w: number; h: number };
        if (!box.w || !box.h)
          throw new AppError('unsupportedFormat', 'SVG image could not be decoded');
        const captured = await win.webContents.capturePage({
          x: 0,
          y: 0,
          width: box.w,
          height: box.h,
        });
        return { png: captured.toPNG(), width: box.w, height: box.h };
      } finally {
        win.destroy();
      }
    }
    const image = nativeImage.createFromPath(filePath);
    if (image.isEmpty()) throw new AppError('unsupportedFormat', 'Image file could not be read');
    const { width, height } = image.getSize();
    const scaled =
      Math.max(width, height) > maxEdge
        ? image.resize(width >= height ? { width: maxEdge } : { height: maxEdge })
        : image;
    const finalSize = scaled.getSize();
    return { png: scaled.toPNG(), width: finalSize.width, height: finalSize.height };
  }

  ipcMain.handle(IPC.brandGet, async () => {
    try {
      return { ok: true, value: await getBrandState(dataDir) };
    } catch (error) {
      return asError(error);
    }
  });

  ipcMain.handle(IPC.brandUpdate, async (_event, patch: unknown) => {
    try {
      updateBrandSettings(dataDir, patch);
      return { ok: true, value: await getBrandState(dataDir) };
    } catch (error) {
      return asError(error);
    }
  });

  ipcMain.handle(IPC.brandUploadLogo, async (event, title: unknown) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender);
      const options = {
        title: typeof title === 'string' ? title.slice(0, 120) : undefined,
        properties: ['openFile' as const],
        filters: [{ name: 'Logo', extensions: [...BRAND_LOGO_EXTENSIONS] }],
      };
      const picked = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);
      if (picked.canceled || !picked.filePaths[0]) return { ok: true, value: null };
      const filePath = picked.filePaths[0];
      if (statSync(filePath).size > 20 * 1024 * 1024)
        throw new AppError('unsupportedFormat', 'Logo file is larger than 20 MB');
      const { png, width, height } = await rasterizeImageToPng(filePath, 1024);
      saveBrandLogoPng(dataDir, png, basename(filePath), { width, height });
      log().event({
        category: 'action',
        message: 'brand logo uploaded',
        data: { name: basename(filePath) },
      });
      return { ok: true, value: await getBrandState(dataDir) };
    } catch (error) {
      return asError(error);
    }
  });

  ipcMain.handle(IPC.brandClearLogo, async () => {
    try {
      clearBrandLogo(dataDir);
      log().event({ category: 'action', message: 'brand logo cleared' });
      return { ok: true, value: await getBrandState(dataDir) };
    } catch (error) {
      return asError(error);
    }
  });

  ipcMain.handle(IPC.brandUploadIntro, async (event, title: unknown) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender);
      const options = {
        title: typeof title === 'string' ? title.slice(0, 120) : undefined,
        properties: ['openFile' as const],
        filters: [{ name: 'Intro', extensions: [...BRAND_INTRO_EXTENSIONS] }],
      };
      const picked = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);
      if (picked.canceled || !picked.filePaths[0]) return { ok: true, value: null };
      const runtime = resolveRenderRuntime({
        packaged: app.isPackaged,
        resourcesPath: process.resourcesPath,
        projectRoot: join(__dirname, '..', '..'),
      });
      await saveBrandIntroFile(dataDir, picked.filePaths[0], {
        binariesDirectory: runtime.binariesDirectory,
        rasterizeImage: (path) => rasterizeImageToPng(path, 1920),
      });
      log().event({
        category: 'action',
        message: 'brand intro uploaded',
        data: { name: basename(picked.filePaths[0]) },
      });
      return { ok: true, value: await getBrandState(dataDir) };
    } catch (error) {
      return asError(error);
    }
  });

  ipcMain.handle(IPC.brandClearIntro, async () => {
    try {
      clearBrandIntro(dataDir);
      log().event({ category: 'action', message: 'brand intro cleared' });
      return { ok: true, value: await getBrandState(dataDir) };
    } catch (error) {
      return asError(error);
    }
  });

  ipcMain.handle(IPC.postsLoad, (_event, projectFile: unknown) =>
    aiResult(async () => loadProjectPosts(dataDir, z.string().max(4096).parse(projectFile))),
  );

  ipcMain.handle(IPC.postsQuote, (_event, request: unknown) =>
    aiResult(async () => quoteProjectPosts(dataDir, aiService(), request)),
  );

  ipcMain.handle(IPC.postsGenerate, (_event, request: unknown, approvedUsd: unknown) =>
    aiResult(async () => {
      const approved = z.number().nonnegative().parse(approvedUsd);
      const quote = quoteProjectPosts(dataDir, aiService(), request);
      if (quote.usd > approved + 1e-6) throw new ProviderError('invalid');
      return generateProjectPosts(dataDir, aiService(), request);
    }),
  );

  ipcMain.handle(IPC.postsSave, (_event, projectFile: unknown, data: unknown) =>
    aiResult(async () => saveProjectPosts(dataDir, z.string().max(4096).parse(projectFile), data)),
  );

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
    const dockIcon = appIcon();
    if (process.platform === 'darwin' && dockIcon) app.dock?.setIcon(dockIcon);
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
