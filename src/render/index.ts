/**
 * Video rendering with Remotion and FFmpeg. Node-only parts (renderProject, assetServer) are
 * imported from their files by the main process and the render worker.
 */
export const moduleInfo = {
  name: 'render',
  ready: true,
} as const;

export { COMPOSITION_ID } from './compositionProps';
