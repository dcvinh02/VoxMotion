import type { Project } from '../core/project/schema';

export const COMPOSITION_ID = 'VoxProject';

export interface VoxVideoProps extends Record<string, unknown> {
  project: Project;
  brandBookends?: boolean;
  coverTitle?: string;
  viewport?: { width: number; height: number };
  /** Where project assets are served during rendering (a local, offline HTTP server). */
  assetBaseUrl: string;
}
