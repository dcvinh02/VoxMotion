import type {
  AppSettings,
  BootstrapInfo,
  DataInfo,
  DialogLabels,
  IpcResult,
  MoveProgress,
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
  renderDemo(format: VideoFormat): Promise<IpcResult<DemoRenderResult>>;
  cancelRender(): Promise<void>;
  onRenderProgress(listener: (progress: RenderProgress) => void): () => void;
}

declare global {
  interface Window {
    voxmotion: VoxMotionApi;
  }
}
