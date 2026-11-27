import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import type { NewLogEvent } from './events';

export interface RotatingFileOptions {
  /** Rotate when the current file passes this size. */
  maxBytes?: number;
  /** How many old files to keep (voxmotion.1.log … voxmotion.N.log). */
  maxFiles?: number;
}

/** One JSON line per event in logs/voxmotion.log, rotated by size. Main process only. */
export class RotatingFile {
  readonly maxBytes: number;
  readonly maxFiles: number;

  constructor(
    readonly file: string,
    options: RotatingFileOptions = {},
  ) {
    this.maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
    this.maxFiles = options.maxFiles ?? 5;
    mkdirSync(dirname(file), { recursive: true });
  }

  write(event: NewLogEvent): void {
    const line = `${JSON.stringify(event)}\n`;
    if (existsSync(this.file) && statSync(this.file).size + line.length > this.maxBytes)
      this.rotate();
    appendFileSync(this.file, line, 'utf8');
  }

  /** Paths of the current and rotated files, newest first. */
  files(): string[] {
    const dir = dirname(this.file);
    if (!existsSync(dir)) return [];
    const rotated = readdirSync(dir)
      .map((name) => /^(.*)\.(\d+)\.log$/.exec(name))
      .filter((m): m is RegExpExecArray => m !== null && join(dir, `${m[1]}.log`) === this.file)
      .sort((a, b) => Number(a[2]) - Number(b[2]))
      .map((m) => join(dir, m[0]));
    return existsSync(this.file) ? [this.file, ...rotated] : rotated;
  }

  /** Removes rotated files (used when the user clears all logs). */
  clearRotated(): void {
    for (const file of this.files().slice(1)) rmSync(file, { force: true });
  }

  private numbered(n: number): string {
    return this.file.replace(/\.log$/, `.${n}.log`);
  }

  private rotate(): void {
    rmSync(this.numbered(this.maxFiles), { force: true });
    for (let n = this.maxFiles - 1; n >= 1; n--) {
      if (existsSync(this.numbered(n))) renameSync(this.numbered(n), this.numbered(n + 1));
    }
    renameSync(this.file, this.numbered(1));
  }
}
