import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  DATA_DIRECTORIES,
  DATA_FILES,
  DATA_LAYOUT_VERSION,
  type DataMarker,
} from '@core/dataLayout';
import { DEFAULT_SETTINGS } from '@core/settings';

export interface LayoutReport {
  created: string[];
  missing: string[];
}

function writeJsonAtomic(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameSync(tmp, file);
}

/** Creates every folder and file of the SPEC 4 layout that is missing. Safe to call every start. */
export function ensureDataLayout(
  dataDir: string,
  now: () => Date = () => new Date(),
): LayoutReport {
  const created: string[] = [];
  mkdirSync(dataDir, { recursive: true });
  for (const dir of DATA_DIRECTORIES) {
    const full = join(dataDir, dir);
    if (!existsSync(full)) {
      mkdirSync(full, { recursive: true });
      created.push(dir);
    }
  }
  const marker = join(dataDir, DATA_FILES.marker);
  if (!existsSync(marker)) {
    const value: DataMarker = {
      app: 'VoxMotion',
      layoutVersion: DATA_LAYOUT_VERSION,
      createdAt: now().toISOString(),
    };
    writeJsonAtomic(marker, value);
    created.push(DATA_FILES.marker);
  }
  const settings = join(dataDir, DATA_FILES.settings);
  if (!existsSync(settings)) {
    writeJsonAtomic(settings, DEFAULT_SETTINGS);
    created.push(DATA_FILES.settings);
  }
  const libraryDb = join(dataDir, DATA_FILES.libraryDb);
  if (!existsSync(libraryDb)) {
    // The asset library fills this database in later batches; create it now so the layout is complete.
    const db = new DatabaseSync(libraryDb);
    db.exec('PRAGMA user_version = 0;');
    db.close();
    created.push(DATA_FILES.libraryDb);
  }
  return { created, missing: verifyDataLayout(dataDir) };
}

/** Lists layout entries that do not exist (empty when the folder is complete). */
export function verifyDataLayout(dataDir: string): string[] {
  const expected = [
    ...DATA_DIRECTORIES,
    DATA_FILES.settings,
    DATA_FILES.libraryDb,
    DATA_FILES.marker,
  ];
  return expected.filter((entry) => !existsSync(join(dataDir, entry)));
}

export function isDataFolder(dir: string): boolean {
  try {
    const marker = JSON.parse(
      readFileSync(join(dir, DATA_FILES.marker), 'utf8'),
    ) as Partial<DataMarker>;
    return marker.app === 'VoxMotion';
  } catch {
    return false;
  }
}

/**
 * Remembers where the data folder is. Stored in Electron's own profile folder (not in the data
 * folder itself), so the app can find the data after it has been moved.
 */
export class DataLocation {
  readonly file: string;

  constructor(
    profileDir: string,
    readonly defaultDir: string,
  ) {
    this.file = join(profileDir, 'data-location.json');
  }

  get(): string {
    try {
      const value = JSON.parse(readFileSync(this.file, 'utf8')) as { dataDir?: unknown };
      if (typeof value.dataDir === 'string' && value.dataDir) return value.dataDir;
    } catch {
      // First start or unreadable file: use the default place.
    }
    return this.defaultDir;
  }

  set(dataDir: string): void {
    writeJsonAtomic(this.file, { dataDir });
  }
}
