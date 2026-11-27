import { z } from 'zod';

export const PAPER_MARKS = ['fibres', 'print', 'creases', 'flecks', 'stains'] as const;
const amount = z.number().min(0).max(1);
const materialSchema = z.object({
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  fibre: amount,
  grain: amount,
  relief: amount,
  marks: z.enum(PAPER_MARKS),
});
export type PaperMaterial = z.infer<typeof materialSchema>;

export const PAPER_MATERIALS = {
  cream: { color: '#f6ebd0', fibre: 0.24, grain: 0.22, relief: 0.12, marks: 'fibres' },
  kraft: { color: '#ba8959', fibre: 0.55, grain: 0.42, relief: 0.23, marks: 'fibres' },
  newsprint: { color: '#dad6c7', fibre: 0.28, grain: 0.32, relief: 0.35, marks: 'print' },
  cardboard: { color: '#b4976a', fibre: 0.65, grain: 0.29, relief: 0.59, marks: 'fibres' },
  roughColor: { color: '#849c81', fibre: 0.35, grain: 0.68, relief: 0.31, marks: 'flecks' },
  crumpled: { color: '#f2ede4', fibre: 0.18, grain: 0.24, relief: 0.64, marks: 'creases' },
  art: { color: '#b9c7dc', fibre: 0.55, grain: 0.29, relief: 0.27, marks: 'flecks' },
  aged: { color: '#d5af71', fibre: 0.33, grain: 0.43, relief: 0.57, marks: 'stains' },
} satisfies Record<string, PaperMaterial>;

export const customPaperSchema = materialSchema
  .extend({ name: z.string().trim().min(1).max(60) })
  .refine(({ name }) => !Object.hasOwn(PAPER_MATERIALS, name));
export type CustomPaper = z.infer<typeof customPaperSchema>;
export const MAX_CUSTOM_PAPERS = 32;
export const customPapersSchema = z
  .array(customPaperSchema)
  .max(MAX_CUSTOM_PAPERS)
  .refine((papers) => new Set(papers.map(({ name }) => name.toLowerCase())).size === papers.length);

export const DEFAULT_PAPER_INTENSITY = 65;

export function isPaperIntensity(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}

export function paperMaterial(name: unknown, custom: readonly CustomPaper[] = []): PaperMaterial {
  if (typeof name === 'string' && Object.hasOwn(PAPER_MATERIALS, name)) {
    return PAPER_MATERIALS[name as keyof typeof PAPER_MATERIALS];
  }
  return custom.find((paper) => paper.name === name) ?? PAPER_MATERIALS.cream;
}

export function hasPaper(name: unknown, custom: readonly CustomPaper[]): name is string {
  return (
    typeof name === 'string' &&
    (Object.hasOwn(PAPER_MATERIALS, name) || custom.some((paper) => paper.name === name))
  );
}
