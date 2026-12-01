import type {
  EditorCommand,
  EditorResult,
  ScriptProjectSummary,
  VoiceProgress,
} from '../core/project/scriptEditor';
import type { PronunciationDictionary } from '../core/speech/pronunciation';
import type { VieNeuProgress, VieNeuStatus } from '../core/speech/vieneu';
import type { AiResult } from '../core/ai';
import type { ScriptBrief, ScriptQuote, ScriptRun } from '../core/project/scriptDraft';
import type { AiApi } from '../core/ai';
import type {
  ImportItem,
  ImportProgress,
  ImportRequest,
  ImportResult,
  RecognitionOptions,
} from '../core/libraryImport';
import type {
  LibraryAsset,
  LibraryChange,
  LibraryOverview,
  LibraryCategory,
  LibraryQuery,
  CategoryEdit,
  LibrarySearch,
} from '../core/library';
import type {
  FontImportReport,
  SavedTextStyle,
  TextStyle,
  TypographyLibrary,
} from '../core/textStyles';
import type {
  AppSettings,
  BootstrapInfo,
  BrandSettingsPatch,
  BrandState,
  DataInfo,
  DialogLabels,
  IpcResult,
  MoveProgress,
  PostGenerateRequest,
  PostProjectContext,
  PostsQuote,
  SavedPosts,
  SettingsPatch,
} from '../core/index';
import type { LogInput, LogPage, LogQuery } from '../logging/events';
import type { VideoFormat } from '../core/project/formats';
import type { RenderProgress, RenderResult } from '../render/types';

export interface DemoRenderResult extends RenderResult {
  projectDir: string;
  format: VideoFormat;
}

export type LogExportFormat = 'jsonl' | 'txt';

/** The only bridge between the interface and the main process. */
export interface VoxMotionApi {
  pronunciationExport(entries: PronunciationDictionary): Promise<AiResult<boolean>>;
  vieneuStatus(): Promise<VieNeuStatus>;
  vieneuInstall(): Promise<IpcResult<VieNeuStatus>>;
  vieneuCancel(): Promise<void>;
  vieneuUninstall(): Promise<VieNeuStatus>;
  onVieNeuProgress(listener: (value: VieNeuProgress) => void): () => void;
  scriptProjects(): Promise<AiResult<ScriptProjectSummary[]>>;
  scriptDelete(file: string): Promise<AiResult<boolean>>;
  openStudio(file: string): Promise<AiResult<boolean>>;
  onVoiceProgress(listener: (value: VoiceProgress & { file: string }) => void): () => void;
  scriptEdit(file: string, command: EditorCommand): Promise<AiResult<EditorResult>>;
  artwork(command: {
    action: 'list' | 'quote' | 'draw' | 'select';
    description?: string;
    note?: string;
    id?: string;
    approvedUsd?: number;
    mode?: 'svg' | 'raster';
  }): Promise<
    AiResult<{
      usd: number;
      versions: {
        id: string;
        png: string;
        note?: string;
        costUsd?: number;
        description: string;
        mode?: 'svg' | 'raster';
      }[];
    }>
  >;
  scriptQuote(input: ScriptBrief): Promise<AiResult<ScriptQuote>>;
  scriptRun(input: ScriptBrief, approvedUsd: number): Promise<AiResult<ScriptRun>>;
  scriptCancel(): Promise<void>;
  aiState: AiApi['state'];
  aiSave: AiApi['save'];
  aiRoute: AiApi['route'];
  aiBudget: AiApi['budget'];
  aiList: AiApi['list'];
  aiCheck: AiApi['check'];
  importRun(
    id: string,
    request: ImportRequest,
    options?: RecognitionOptions,
  ): Promise<ImportResult>;
  importDrop(id: string, files: File[], options?: RecognitionOptions): Promise<ImportResult>;
  importCancel(id: string): Promise<void>;
  onImportProgress(listener: (value: ImportProgress & { id: string }) => void): () => void;
  importList(): Promise<ImportItem[]>;
  importPreview(id: string, audio: boolean): Promise<string>;
  libraryOverview(): Promise<LibraryOverview>;
  libraryChange(change: LibraryChange): Promise<void>;
  libraryProjects(id: number): Promise<string[]>;
  libraryCategories(): Promise<LibraryCategory[]>;
  librarySearch(query: LibraryQuery): Promise<LibrarySearch>;
  libraryEditCategory(input: CategoryEdit): Promise<LibraryCategory>;
  libraryIndex(): Promise<number>;
  libraryThumbnail(id: number): Promise<string>;
  libraryPreview(id: number): Promise<string>;
  libraryReview(id: number, review: LibraryAsset['review']): Promise<void>;
  libraryModel(): Promise<boolean>;
  libraryDownloadModel(): Promise<void>;
  librarySummary(limit?: number): Promise<string>;
  libraryCandidates(query: LibraryQuery): Promise<LibrarySearch>;
  getBootstrap(): Promise<BootstrapInfo>;
  updateSettings(patch: SettingsPatch): Promise<AppSettings>;
  /** Puts text on the clipboard (used by "Copy technical details"). */
  copyText(text: string): Promise<void>;
  /** Opens the data folder in Finder / File Explorer. */
  openDataFolder(): Promise<void>;
  /** Shows a file the app wrote (e.g. an exported log) in Finder / File Explorer. */
  showItemInFolder(path: string): Promise<void>;

  dataInfo(): Promise<DataInfo>;
  /** Native folder picker. Returns the folder the data would move to, or null if cancelled. */
  chooseDataFolder(labels: DialogLabels): Promise<string | null>;
  moveDataFolder(
    target: string,
  ): Promise<IpcResult<{ dataDir: string; files: number; bytes: number }>>;
  cancelDataMove(): Promise<void>;
  onDataMoveProgress(listener: (progress: MoveProgress) => void): () => void;

  log(event: LogInput): void;
  queryLogs(query: LogQuery): Promise<LogPage>;
  logProjects(): Promise<string[]>;
  /** Native save dialog, then writes the matching events. null if the user cancelled. */
  exportLogs(
    query: LogQuery,
    format: LogExportFormat,
    labels: DialogLabels,
  ): Promise<IpcResult<{ path: string; count: number } | null>>;
  /** Deletes events older than `before` (ISO time), or all events. Returns how many. */
  clearLogs(before: string | null): Promise<number>;
  onLogsChanged(listener: () => void): () => void;

  /** Renders the 10-second sample project in a background process (one render at a time). */
  typographyList(): Promise<TypographyLibrary>;
  typographyImport(folder: boolean, title: string): Promise<FontImportReport>;
  typographyFont(id: string): Promise<string>;
  typographySave(id: string | null, style: TextStyle): Promise<SavedTextStyle>;
  pickFlowImages(): Promise<AiResult<{ id: string; name: string }[]>>;
  renderScript(file: string): Promise<IpcResult<DemoRenderResult>>;
  renderDemo(format: VideoFormat): Promise<IpcResult<DemoRenderResult>>;
  cancelRender(): Promise<void>;
  onRenderProgress(listener: (progress: RenderProgress) => void): () => void;

  /** Brand Kit (manual upload only — logo overlay & intro media). */
  brandGet(): Promise<IpcResult<BrandState>>;
  brandUpdate(patch: BrandSettingsPatch): Promise<IpcResult<BrandState>>;
  brandUploadLogo(title?: string): Promise<IpcResult<BrandState | null>>;
  brandClearLogo(): Promise<IpcResult<BrandState>>;
  brandUploadIntro(title?: string): Promise<IpcResult<BrandState | null>>;
  brandClearIntro(): Promise<IpcResult<BrandState>>;

  /** Multi-platform AI social posts generator & draft persistence per project. */
  postsLoad(projectFile: string): Promise<AiResult<PostProjectContext>>;
  postsQuote(request: PostGenerateRequest): Promise<AiResult<PostsQuote>>;
  postsGenerate(request: PostGenerateRequest, approvedUsd: number): Promise<AiResult<SavedPosts>>;
  postsSave(projectFile: string, data: SavedPosts): Promise<AiResult<SavedPosts>>;
}

declare global {
  interface Window {
    voxmotion: VoxMotionApi;
  }
}
