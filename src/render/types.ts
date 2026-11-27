/** Render progress and results, shared by the main process, the worker and the interface. */
export type RenderStage = 'preparing' | 'rendering' | 'encoding' | 'finishing';

export interface RenderProgress {
  stage: RenderStage;
  /** 0–1 over the whole job. */
  progress: number;
  renderedFrames: number;
  encodedFrames: number;
  totalFrames: number;
}

export interface RenderResult {
  output: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  bytes: number;
}
