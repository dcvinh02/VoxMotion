import type { Vendor } from '@core/ai';
import type { IconName } from '../../components/Icon';

/** Service names are product names: shown as-is in every language. */
export const VENDOR_NAMES: Record<Vendor, string> = {
  claude: 'Claude',
  openai: 'OpenAI',
  gemini: 'Gemini',
  compatible: 'OpenAI-compatible',
  elevenlabs: 'ElevenLabs',
  google: 'Google Cloud',
  local: 'Local TTS',
};

/** Short monogram and accent colour for each service badge. */
export const VENDOR_MARKS: Record<Vendor, { mark: string; color: string }> = {
  claude: { mark: 'Cl', color: '#D97757' },
  openai: { mark: 'AI', color: '#10A37F' },
  gemini: { mark: 'Ge', color: '#4E86F7' },
  compatible: { mark: 'API', color: '#8B6CF0' },
  elevenlabs: { mark: '11', color: '#E7E2D8' },
  google: { mark: 'G', color: '#EA5A47' },
  local: { mark: 'PC', color: '#F5C518' },
};

export const JOB_ICONS: Record<string, IconName> = {
  script: 'doc',
  draw: 'brand',
  grade: 'checkCircle',
  summary: 'list',
  post: 'posts',
  recognition: 'eye',
};
