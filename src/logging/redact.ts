/**
 * Removes secrets before anything is logged, shown or exported.
 * Three layers: (1) fields whose name looks secret, (2) values shaped like known API keys,
 * (3) exact secrets the app knows about (registered when a key is entered or loaded).
 */

const SECRET_FIELD =
  /(api[-_]?key|apikey|access[-_]?key|secret|token|password|passwd|passphrase|authorization|cookie|credential|private[-_]?key|session)/i;

/** Shapes of provider keys and tokens. Kept deliberately broad: a false positive only hides text. */
const SECRET_PATTERNS: RegExp[] = [
  /\bsk-(?:ant-|proj-|live-|test-)?[A-Za-z0-9_-]{8,}/g, // Anthropic, OpenAI and similar
  /\bsk_[A-Za-z0-9]{16,}/g, // ElevenLabs (new), Stripe-like
  /\bAIza[0-9A-Za-z_-]{20,}/g, // Google
  /\bxi-[A-Za-z0-9]{16,}/g, // ElevenLabs (old)
  /\b(?:gsk|hf|xai|r8|pplx|ghp|gho|ghs|glpat)[-_][A-Za-z0-9_-]{16,}/g, // Groq, Hugging Face, xAI, Replicate, Perplexity, GitHub, GitLab
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, // JWT
  /\bBearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi,
  // key=… / api_key=… / token=… in URLs, headers and command lines
  /\b((?:api[-_]?key|key|token|access[-_]?token|secret|password)\s*[=:]\s*)["']?[^\s"'&,;]{6,}/gi,
];

export const REDACTED = '[redacted]';

const knownSecrets = new Set<string>();

/** Registers an exact secret (e.g. an API key the user typed) so it is hidden everywhere. */
export function registerSecret(value: string | null | undefined): void {
  if (value && value.trim().length >= 6) knownSecrets.add(value.trim());
}

export function forgetSecret(value: string): void {
  knownSecrets.delete(value.trim());
}

export function redactString(value: string): string {
  let out = value;
  for (const secret of knownSecrets) out = out.split(secret).join(REDACTED);
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, (match, prefix?: string) =>
      typeof prefix === 'string' && match.startsWith(prefix) && prefix !== match
        ? `${prefix}${REDACTED}`
        : REDACTED,
    );
  }
  return out;
}

/** Deep-copies a value, hiding anything that looks like a secret. Safe for cycles. */
export function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') return redactString(value);
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message) };
  }
  if (Array.isArray(value)) return value.map((item) => redact(item, seen));
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    out[key] =
      SECRET_FIELD.test(key) && inner !== null && inner !== '' ? REDACTED : redact(inner, seen);
  }
  return out;
}
