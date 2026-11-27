/**
 * Layout of the VoxMotion data folder (SPEC 4). It lives outside the install folder and can be
 * moved in Settings. Category / sub-group folders inside library/images etc. are created on import.
 */
export const DATA_DIRECTORIES = [
  'library',
  'library/images',
  'library/maps',
  'library/text-styles',
  'library/fonts',
  'library/audio',
  'library/audio/music',
  'library/audio/sfx',
  'library/audio/voice',
  'library/audio/ambience',
  'library/thumbnails',
  'imports',
  'projects',
  'demo-projects',
  'logs',
  'cache',
] as const;

export const DATA_FILES = {
  settings: 'settings.json',
  libraryDb: 'library/library.db',
  /** Identifies a folder as VoxMotion data, so the app never moves or deletes a foreign folder. */
  marker: '.voxmotion-data.json',
} as const;

export const DATA_FOLDER_NAME = 'VoxMotion';
export const DATA_LAYOUT_VERSION = 1;

export interface DataMarker {
  app: 'VoxMotion';
  layoutVersion: number;
  createdAt: string;
}

export interface DataInfo {
  dataDir: string;
  defaultDir: string;
}

export interface MoveProgress {
  phase: 'scan' | 'copy' | 'verify' | 'cleanup';
  copiedBytes: number;
  totalBytes: number;
  copiedFiles: number;
  totalFiles: number;
  /** Path relative to the data folder. */
  currentFile: string | null;
}

/** Result shape for IPC calls whose errors must keep their kind across processes. */
export type IpcResult<T> =
  { ok: true; value: T } | { ok: false; error: { kind: string; message: string } };
