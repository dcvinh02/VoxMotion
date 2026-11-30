import type { Language } from './locale';
import type { AppSettings } from './settings';

/** Everything the interface needs before its first paint. */
export interface BootstrapInfo {
  settings: AppSettings;
  /** Language detected from the operating system, used when settings.language is null. */
  systemLanguage: Language;
  platform: 'darwin' | 'win32' | 'linux' | 'other';
  appVersion: string;
  packaged?: boolean;
  mockMode?: boolean;
}
