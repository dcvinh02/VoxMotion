import { constants, existsSync, readdirSync, statSync, statfsSync } from 'node:fs';
import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { AppError } from '@core/errors';
import type { MoveProgress } from '@core/dataLayout';
import { isDataFolder } from './dataDir';

/** Files the OS puts in folders by itself; a folder containing only these counts as empty. */
const IGNORABLE = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);
const SPACE_MARGIN_BYTES = 50 * 1024 * 1024;

export interface MoveOptions {
  signal?: AbortSignal;
  onProgress?: (progress: MoveProgress) => void;
  /** For tests: overrides free space detection. */
  freeBytes?: (dir: string) => number;
}

export interface MoveResult {
  files: number;
  bytes: number;
}

interface Entry {
  rel: string;
  size: number;
}

const isInside = (child: string, parent: string) => {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

function folderIsEmpty(dir: string): boolean {
  return readdirSync(dir).every((name) => IGNORABLE.has(name));
}

/** Checks that `to` can receive the data. Throws AppError('locationNotUsable') otherwise. */
export function checkMoveTarget(from: string, to: string): void {
  const src = resolve(from);
  const dst = resolve(to);
  if (!isAbsolute(to))
    throw new AppError('locationNotUsable', `Target is not an absolute path: ${to}`);
  if (isInside(dst, src) || isInside(src, dst)) {
    throw new AppError(
      'locationNotUsable',
      `Target ${dst} overlaps the current data folder ${src}`,
    );
  }
  if (existsSync(dst)) {
    if (!statSync(dst).isDirectory())
      throw new AppError('locationNotUsable', `Target is a file: ${dst}`);
    if (!folderIsEmpty(dst))
      throw new AppError('locationNotUsable', `Target folder is not empty: ${dst}`);
  }
}

async function listFiles(root: string): Promise<Entry[]> {
  const out: Entry[] = [];
  const walk = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile())
        out.push({ rel: relative(root, full), size: (await stat(full)).size });
    }
  };
  await walk(root);
  return out;
}

async function listDirs(root: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const full = join(dir, entry.name);
        out.push(relative(root, full));
        await walk(full);
      }
    }
  };
  await walk(root);
  return out;
}

function defaultFreeBytes(dir: string): number {
  let probe = dir;
  while (!existsSync(probe) && dirname(probe) !== probe) probe = dirname(probe);
  const fs = statfsSync(probe);
  return Number(fs.bavail) * Number(fs.bsize);
}

/**
 * Moves the data folder safely: copy every file, check each copy, and only then delete the old
 * folder. Cancelling or any error removes the partial copy and leaves the old folder untouched.
 * Close every open database inside `from` before calling.
 */
export async function moveDataDirectory(
  from: string,
  to: string,
  options: MoveOptions = {},
): Promise<MoveResult> {
  const src = resolve(from);
  const dst = resolve(to);
  const { signal, onProgress } = options;
  checkMoveTarget(src, dst);
  if (!isDataFolder(src))
    throw new AppError('locationNotUsable', `Not a VoxMotion data folder: ${src}`);

  const createdTarget = !existsSync(dst);
  const progress: MoveProgress = {
    phase: 'scan',
    copiedBytes: 0,
    totalBytes: 0,
    copiedFiles: 0,
    totalFiles: 0,
    currentFile: null,
  };
  const report = () => onProgress?.({ ...progress });
  const checkCancel = () => {
    if (signal?.aborted) throw new AppError('cancelled', 'Data move cancelled');
  };

  report();
  const files = await listFiles(src);
  const dirs = await listDirs(src);
  progress.totalFiles = files.length;
  progress.totalBytes = files.reduce((sum, f) => sum + f.size, 0);

  const free = (options.freeBytes ?? defaultFreeBytes)(dst);
  if (free < progress.totalBytes + SPACE_MARGIN_BYTES) {
    throw new AppError(
      'diskFull',
      `Not enough space at ${dst}: need ${progress.totalBytes} bytes, ${free} free`,
    );
  }

  try {
    checkCancel();
    progress.phase = 'copy';
    await mkdir(dst, { recursive: true });
    for (const dir of dirs) await mkdir(join(dst, dir), { recursive: true });
    for (const file of files) {
      checkCancel();
      progress.currentFile = file.rel;
      report();
      await copyFile(join(src, file.rel), join(dst, file.rel), constants.COPYFILE_EXCL);
      progress.copiedBytes += file.size;
      progress.copiedFiles += 1;
    }

    checkCancel();
    progress.phase = 'verify';
    progress.currentFile = null;
    report();
    for (const file of files) {
      const copied = await stat(join(dst, file.rel)).catch(() => null);
      if (!copied || copied.size !== file.size) {
        throw new AppError('fileCorrupt', `Copy check failed for ${file.rel}`);
      }
    }
    checkCancel();
  } catch (error) {
    // Leave the old folder as it was and remove the partial copy.
    if (createdTarget) await rm(dst, { recursive: true, force: true });
    else
      for (const name of readdirSync(dst))
        if (!IGNORABLE.has(name)) await rm(join(dst, name), { recursive: true, force: true });
    throw error;
  }

  // Past this point the new copy is complete; the old folder is removed.
  progress.phase = 'cleanup';
  report();
  await rm(src, { recursive: true, force: true });
  return { files: files.length, bytes: progress.totalBytes };
}
