import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { applySettingsPatch, normalizeSettings, type AppSettings } from '@core/settings';

export const SETTINGS_FILE = 'settings.json';

/** Reads and writes settings.json in the data folder. Broken files fall back to defaults. */
export class SettingsStore {
  private current: AppSettings;
  private path: string;

  constructor(dataDir: string) {
    this.path = join(dataDir, SETTINGS_FILE);
    this.current = this.load();
  }

  get file(): string {
    return this.path;
  }

  /** Points the store at a new data folder (after it was moved) and reloads. */
  relocate(dataDir: string): void {
    this.path = join(dataDir, SETTINGS_FILE);
    this.current = this.load();
  }

  get(): AppSettings {
    return { ...this.current };
  }

  update(patch: unknown): AppSettings {
    this.current = applySettingsPatch(this.current, patch);
    this.save();
    return this.get();
  }

  private load(): AppSettings {
    try {
      return normalizeSettings(JSON.parse(readFileSync(this.path, 'utf8')));
    } catch {
      return normalizeSettings(undefined);
    }
  }

  private save(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(this.current, null, 2)}\n`, 'utf8');
    renameSync(tmp, this.file);
  }
}
