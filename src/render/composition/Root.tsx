import { Composition } from 'remotion';
import { createDemoProject } from '../../core/project/demo';
import { VIDEO_FORMATS } from '../../core/project/formats';
import { COMPOSITION_ID, type VoxVideoProps } from '../compositionProps';
import { VoxVideo } from './VoxVideo';

const defaults: VoxVideoProps = {
  project: createDemoProject('16:9', new Date(0)),
  assetBaseUrl: '',
};

export function Root() {
  return (
    <Composition
      id={COMPOSITION_ID}
      component={VoxVideo}
      defaultProps={defaults}
      width={1920}
      height={1080}
      fps={30}
      durationInFrames={300}
      calculateMetadata={({ props }) => {
        const { timeline, settings } = props.project;
        const size = VIDEO_FORMATS[settings.format];
        return {
          durationInFrames: timeline.durationInFrames,
          fps: timeline.fps,
          width: size.width,
          height: size.height,
        };
      }}
    />
  );
}
