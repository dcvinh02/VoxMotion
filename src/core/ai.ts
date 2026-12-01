import { z } from 'zod';

export const vendors = [
  'claude',
  'openai',
  'gemini',
  'compatible',
  'elevenlabs',
  'google',
  'local',
] as const;
export const providerGroups = {
  tasks: ['claude', 'openai', 'gemini', 'compatible'],
  speech: ['elevenlabs', 'openai', 'google', 'local'],
} as const;
export type ProviderGroup = keyof typeof providerGroups;
export const jobs = ['script', 'draw', 'grade', 'summary', 'post', 'recognition'] as const;
export const providerSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(100),
  vendor: z.enum(vendors),
  group: z.enum(['tasks', 'speech']).optional(),
  endpoint: z.string().trim().max(500).optional(),
});
export const saveProviderSchema = providerSchema.extend({
  key: z
    .string()
    .trim()
    .max(8192)
    .regex(/^[\x21-\x7e]*$/)
    .optional(),
});
export type ProviderConfig = z.infer<typeof providerSchema>;
export type Vendor = ProviderConfig['vendor'];
export type CatalogItem = {
  id: string;
  name: string;
  image?: boolean;
  json?: boolean;
  context?: number;
  languages?: string[];
  tier?: 'free' | 'paid';
};
export const keyHelp: Partial<Record<Vendor, string>> = {
  claude: 'https://platform.claude.com/docs/en/api/authentication',
  compatible: 'https://docs.ollama.com/api/openai-compatibility',
  openai: 'https://platform.openai.com/api-keys',
  gemini: 'https://ai.google.dev/gemini-api/docs/api-key',
  elevenlabs: 'https://elevenlabs.io/docs/api-reference/authentication',
  google: 'https://docs.cloud.google.com/text-to-speech/docs/authentication',
  local: 'https://github.com/remsky/Kokoro-FastAPI',
};
export const routingSchema = z.partialRecord(
  z.enum(jobs),
  z.object({
    provider: z.string().uuid(),
    model: z.string().min(1).max(300),
  }),
);
const money = z.number().finite().min(0).max(1e9);
export const budgetSchema = z.object({
  usdToVnd: money.positive(),
  limitUsd: money,
  rates: z
    .array(
      z.object({
        provider: z.string().uuid(),
        model: z.string().min(1).max(300),
        input: money,
        output: money,
        chars: money,
      }),
    )
    .max(10000),
});
export type Budget = z.infer<typeof budgetSchema>;
export type Routing = z.infer<typeof routingSchema>;
export type AiError =
  | 'missingKey'
  | 'auth'
  | 'alignmentRuntime'
  | 'artworkQuality'
  | 'alignmentFailed'
  | 'unapproved'
  | 'unsupportedClaims'
  | 'staleScript'
  | 'permission'
  | 'voicePermission'
  | 'credentialFormat'
  | 'changedDestination'
  | 'quota'
  | 'model'
  | 'network'
  | 'response'
  | 'invalid'
  | 'storage'
  | 'budget'
  | 'price'
  | 'cancelled';
export type AiResult<T> = { ok: true; data: T } | { ok: false; error: AiError };
export type AiState = {
  providers: (ProviderConfig & { hasKey: boolean })[];
  routes: Routing;
  budget: Budget;
  spent: number;
  history: { provider: string; model: string; usd: number; date: string; artworkId?: string }[];
};
export type AiApi = {
  state(): Promise<AiResult<AiState>>;
  save(input: z.infer<typeof saveProviderSchema>): Promise<AiResult<AiState>>;
  route(routes: Routing): Promise<AiResult<AiState>>;
  budget(budget: Budget): Promise<AiResult<AiState>>;
  list(id: string, kind: 'models' | 'voices', refresh?: boolean): Promise<AiResult<CatalogItem[]>>;
  check(
    input: z.infer<typeof saveProviderSchema>,
    save?: boolean,
  ): Promise<
    AiResult<{
      latencyMs: number;
      warning?: 'voicePermission';
      state?: AiState;
    }>
  >;
};
