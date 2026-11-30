export const VIENEU_PROVIDER_ID = 'vieneu-local' as const;
export const VIENEU_MODEL_ID = 'vieneu-tts-int8' as const;
export const VIENEU_SIZE_MB = 650;

export interface VieNeuVoice {
  id: string;
  name: string;
  region: 'north' | 'central' | 'south';
  gender: 'male' | 'female';
}

export const VIENEU_VOICES: readonly VieNeuVoice[] = [
  { id: 'Binh', name: 'Bình (Nam miền Bắc)', region: 'north', gender: 'male' },
  { id: 'Tuyen', name: 'Tuyên (Nam miền Bắc)', region: 'north', gender: 'male' },
  { id: 'Vinh', name: 'Vinh (Nam miền Nam)', region: 'south', gender: 'male' },
  { id: 'Doan', name: 'Đoan (Nữ miền Nam)', region: 'south', gender: 'female' },
  { id: 'Ly', name: 'Ly (Nữ miền Bắc)', region: 'north', gender: 'female' },
  { id: 'Ngoc', name: 'Ngọc (Nữ miền Bắc)', region: 'north', gender: 'female' },
] as const;

export interface VieNeuStatus {
  installed: boolean;
  installing: boolean;
  sizeMb: number;
  pythonFound: boolean;
  version?: string;
  voices: readonly VieNeuVoice[];
}

export interface VieNeuProgress {
  phase: 'venv' | 'install' | 'verify' | 'done';
  fraction: number;
  detail?: string;
}
