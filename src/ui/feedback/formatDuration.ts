/** How long something took: "320 ms" is handled by callers; "1.5 seconds", then minutes/hours. */
export function formatElapsed(ms: number, language: string): string {
  if (ms >= 60_000) return formatDuration(ms, language);
  return new Intl.NumberFormat(language, {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'long',
    maximumFractionDigits: 1,
  }).format(Math.round(ms / 100) / 10);
}

/** "12 giây", "3 phút", "1,5 giờ" / "12 seconds"… using the platform's own plural rules. */
export function formatDuration(ms: number, language: string): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  const fmt = (value: number, unit: 'second' | 'minute' | 'hour') =>
    new Intl.NumberFormat(language, {
      style: 'unit',
      unit,
      unitDisplay: 'long',
      maximumFractionDigits: 1,
    }).format(value);
  if (seconds < 60) return fmt(seconds, 'second');
  if (seconds < 3600) return fmt(Math.ceil(seconds / 60), 'minute');
  return fmt(Math.round((seconds / 3600) * 10) / 10, 'hour');
}
