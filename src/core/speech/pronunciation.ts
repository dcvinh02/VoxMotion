import { z } from 'zod';

export const pronunciationDictionary = z
  .array(
    z.object({
      written: z.string().trim().min(1).max(100),
      spoken: z.string().trim().min(1).max(150),
      language: z.enum(['vi', 'en', 'all']),
    }),
  )
  .max(500)
  .superRefine((entries, ctx) => {
    const seen = new Set<string>();
    entries.forEach((entry, index) => {
      const key = entry.language + ':' + pronunciationKey(entry.written);
      if (seen.has(key))
        ctx.addIssue({ code: 'custom', path: [index, 'written'], message: 'Duplicate entry' });
      seen.add(key);
    });
  });
export type PronunciationDictionary = z.infer<typeof pronunciationDictionary>;
export const pronunciationKey = (value: string) => value.normalize('NFC').toLowerCase();
export const pronunciationFile = z.object({
  version: z.literal(1),
  entries: pronunciationDictionary,
});

export function pronunciationLayers(
  app: PronunciationDictionary,
  project: PronunciationDictionary,
) {
  const ordered = (entries: PronunciationDictionary) =>
    entries.filter((e) => e.language === 'all').concat(entries.filter((e) => e.language !== 'all'));
  return [...ordered(app), ...ordered(project)];
}
