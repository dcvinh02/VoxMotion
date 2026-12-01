import type { Project } from '../core/project/schema';

export const COMPOSITION_ID = 'VoxProject';

export interface BrandLogoOverlayProp {
  src: string;
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

export interface VoxVideoProps extends Record<string, unknown> {
  project: Project;
  /** Where project assets are served during rendering (a local, offline HTTP server). */
  assetBaseUrl: string;
  /** Optional brand logo overlay stamped onto every frame when enabled in Brand tab. */
  brandLogo?: BrandLogoOverlayProp;
}
