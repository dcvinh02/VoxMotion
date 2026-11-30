import { useMemo } from 'react';
import {
  subtitleWordActive,
  subtitleSeparator,
  subtitleText,
  type Subtitle,
  type SubtitleCue,
} from '../../core/project/subtitles';
import { VIDEO_FORMATS, type VideoFormat } from '../../core/project/formats';
import { sceneSafeRect } from '../../core/project/sceneTemplates';
import { SCENE_LEADING, measureSceneText } from './sceneTypography';
import { fontFamilyFor } from './StyledText';

const APPEARANCE = {
  karaoke: {
    plate: '#1a1612d9',
    ink: '#fffaf0',
    activeInk: '#2b1a08',
    highlight: '#f8c345',
    radius: 0.28,
    stroke: false,
  },
  paper: {
    plate: '#fff0cd',
    ink: '#382a1d',
    activeInk: '#fff5e5',
    highlight: '#874932',
    radius: 0.15,
    stroke: false,
  },
  outline: {
    plate: 'transparent',
    ink: '#ffffff',
    activeInk: '#2b1a08',
    highlight: '#ffcf67',
    radius: 0.09,
    stroke: true,
  },
  band: {
    plate: '#234252f5',
    ink: '#f4fbff',
    activeInk: '#172e39',
    highlight: '#aee5e4',
    radius: 0.03,
    stroke: false,
  },
  marker: {
    plate: '#f2d56b',
    ink: '#33261a',
    activeInk: '#ffffff',
    highlight: '#493a6a',
    radius: 0.06,
    stroke: false,
  },
} satisfies Record<Subtitle['style'], object>;

/** Keep timed tokens intact. Shrink until the same font and budget fit at most two lines. */
export function layoutSubtitle(
  cue: SubtitleCue,
  maxWidth: number,
  maxSize: number,
  family: string,
) {
  const attempt = (size: number) => {
    const lines: number[][] = [[]];
    let value = '';
    let overflow = false;
    cue.words.forEach((word, i) => {
      const separator = value ? subtitleSeparator(cue.words[i - 1]!.text, word.text) : '';
      const next = value + separator + word.text;
      if (value && separator && measureSceneText(next, size, 800, family) > maxWidth) {
        lines.push([i]);
        value = word.text;
      } else {
        lines.at(-1)!.push(i);
        value = next;
      }
      if (measureSceneText(value, size, 800, family) > maxWidth) overflow = true;
    });
    return { lines, fits: lines.length <= 2 && !overflow };
  };
  let low = 1;
  let high = Math.max(1, Math.floor(maxSize));
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (attempt(middle).fits) low = middle;
    else high = middle - 1;
  }
  return { lines: attempt(low).lines, size: low };
}

export function SubtitleView({
  cue,
  frame,
  fps,
  format,
  subtitle,
  family = fontFamilyFor(subtitle.font),
}: {
  cue: SubtitleCue;
  frame: number;
  fps: number;
  format: VideoFormat;
  subtitle: Subtitle;
  family?: string;
}) {
  const safe = sceneSafeRect(format, 'auto');
  const { width, height } = VIDEO_FORMATS[format];
  const unit = Math.min(width, height);
  const look = APPEARANCE[subtitle.style];
  const padding = unit * 0.022;
  const { lines, size } = useMemo(
    () => layoutSubtitle(cue, safe.w - padding * 2, unit * 0.044, family),
    [cue, safe.w, padding, unit, family],
  );
  return (
    <div
      aria-label={subtitleText(cue.words)}
      data-subtitle-cue=""
      style={{
        position: 'absolute',
        left: safe.x,
        bottom: height - safe.y - safe.h,
        width: safe.w,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      <div
        data-subtitle-box=""
        style={{
          boxSizing: 'border-box',
          maxWidth: safe.w,
          padding: `${size * 0.2}px ${padding}px`,
          color: look.ink,
          background: look.plate,
          borderRadius: `${look.radius}em`,
          fontFamily: family,
          fontSize: size,
          fontWeight: 800,
          lineHeight: SCENE_LEADING,
          textAlign: 'center',
          textShadow: look.stroke ? '0 0 0.10em #111, 0 0 0.15em #111, 0 0 0.18em #111' : undefined,
        }}
      >
        {lines.map((line) => (
          <div key={line[0]} data-subtitle-line="" style={{ whiteSpace: 'pre' }}>
            {line.map((index, position) => {
              const word = cue.words[index]!;
              const active = subtitleWordActive(word, frame, fps);
              return (
                <span key={index}>
                  {position ? subtitleSeparator(cue.words[index - 1]!.text, word.text) : ''}
                  <span
                    data-subtitle-word=""
                    data-active={active || undefined}
                    style={
                      active
                        ? {
                            color: look.activeInk,
                            background: look.highlight,
                            borderRadius: '0.15em',
                            textShadow: 'none',
                          }
                        : undefined
                    }
                  >
                    {word.text}
                  </span>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
