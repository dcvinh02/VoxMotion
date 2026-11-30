import { TEXT_STYLES } from '../../core/textStyles';
import { StyledText } from './StyledText';
import { AbsoluteFill, Composition, Sequence } from 'remotion';
import { createDemoProject } from '../../core/project/demo';
import { VIDEO_FORMATS } from '../../core/project/formats';
import { COMPOSITION_ID, type VoxVideoProps } from '../compositionProps';
import { VoxVideo } from './VoxVideo';

const defaults: VoxVideoProps = {
  project: createDemoProject('16:9', new Date(0)),
  assetBaseUrl: '',
};

function ExportComposition(props: VoxVideoProps) {
  const viewport = props.viewport;
  if (!viewport) return <VoxVideo {...props} />;
  const source = VIDEO_FORMATS[props.project.settings.format];
  const scale = Math.min(viewport.width / source.width, viewport.height / source.height);
  return (
    <AbsoluteFill style={{ background: '#181818' }}>
      <div
        style={{
          position: 'absolute',
          width: source.width,
          height: source.height,
          left: (viewport.width - source.width * scale) / 2,
          top: (viewport.height - source.height * scale) / 2,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <Sequence width={source.width} height={source.height} layout="none">
          <VoxVideo {...props} />
        </Sequence>
      </div>
      {props.coverTitle && (
        <div
          style={{
            position: 'absolute',
            left: viewport.width * 0.09,
            bottom: viewport.height * 0.13,
          }}
        >
          <StyledText
            text={props.coverTitle}
            style={
              TEXT_STYLES.find(
                (style) => style.name === props.project.script.scenes[0]?.draft?.textStyle,
              ) ?? TEXT_STYLES[0]!
            }
            width={viewport.width * 0.82}
            height={viewport.height * 0.32}
            maxSize={Math.min(viewport.width, viewport.height) * 0.09}
          />
        </div>
      )}
    </AbsoluteFill>
  );
}

export function Root() {
  return (
    <Composition
      id={COMPOSITION_ID}
      component={ExportComposition}
      defaultProps={defaults}
      width={1920}
      height={1080}
      fps={30}
      durationInFrames={300}
      calculateMetadata={({ props }) => {
        const { timeline, settings } = props.project;
        const size = props.viewport ?? VIDEO_FORMATS[settings.format];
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
