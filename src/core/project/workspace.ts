import { z } from 'zod';

export type ProjectCard = {
  file: string;
  title: string;
  date: string;
  area: 'projects' | 'demo-projects' | 'trash';
  status: 'draft' | 'approved' | 'exported' | 'damaged';
  cover?: string;
  costUsd?: number;
  trashedAt?: string;
  recovered?: boolean;
  editable?: boolean;
};

export const projectAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('duplicate'), file: z.string() }),
  z.object({ action: z.literal('trash'), file: z.string() }),
  z.object({ action: z.literal('restore'), file: z.string() }),
  z.object({ action: z.literal('package'), file: z.string() }),
  z.object({ action: z.literal('import') }),
  z.object({ action: z.literal('clean') }),
]);
export type ProjectAction = z.infer<typeof projectAction>;
