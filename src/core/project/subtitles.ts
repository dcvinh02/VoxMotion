import { z } from 'zod';
import { BUILTIN_FONTS, FONT_ID } from '../textStyles';
import type { Project } from './schema';

export const SUBTITLE_STYLES = ['karaoke', 'paper', 'outline', 'band', 'marker'] as const;
const ms = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const timedWord = z.object({
  /** The original spelling printed on screen and in sidecars. Times are relative to the clip. */
  text: z
    .string()
    .trim()
    .min(1)
    .max(150)
    .refine((text) => !/[\r\n]/u.test(text) && !text.includes('\0')),
  spoken: z.string().max(600).optional(),
  startMs: ms,
  endMs: ms,
});
export const subtitlePreferenceSchema = z.object({
  style: z.enum(SUBTITLE_STYLES).default('karaoke'),
  font: z.union([z.enum(BUILTIN_FONTS), z.string().regex(FONT_ID)]).default('be-vietnam-pro'),
});
export const subtitleSchema = subtitlePreferenceSchema
  .extend({
    words: z.array(timedWord).max(4000),
  })
  .refine(
    ({ words }) =>
      words.every(
        (word, i) => word.endMs > word.startMs && (i === 0 || word.startMs >= words[i - 1]!.endMs),
      ),
    { path: ['words'], message: 'Word timings must be ordered, positive and nonoverlapping' },
  );

export type SubtitlePreference = z.output<typeof subtitlePreferenceSchema>;
export type Subtitle = z.output<typeof subtitleSchema>;
export type SubtitleWord = Subtitle['words'][number];
export type SubtitleCue = { startMs: number; endMs: number; words: SubtitleWord[] };
export const DEFAULT_SUBTITLE = subtitlePreferenceSchema.parse({});
export const subtitleFrame = (timeMs: number, fps: number) => Math.round((timeMs * fps) / 1000);

export function subtitleSeparator(previous: string, next: string): string {
  return /^[,.;:!?…%)\]»”]/u.test(next) || /[([«“]$/u.test(previous) ? '' : ' ';
}

export function subtitleText(words: readonly SubtitleWord[]): string {
  return words.reduce(
    (result, word, i) =>
      result + (i ? subtitleSeparator(words[i - 1]!.text, word.text) : '') + word.text,
    '',
  );
}

/** Prefer punctuation or silence, then a duration/length cap to keep each cue readable. */
export function subtitleCues(words: readonly SubtitleWord[]): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  let pending: SubtitleWord[] = [];
  let length = 0;
  for (const word of words) {
    const last = pending.at(-1);
    const first = pending[0];
    const count = Array.from(word.text).length;
    const punctuation = /^[,.;:!?…%)\]»”]+$/u.test(word.text);
    if (
      first &&
      last &&
      (length + count > 156 ||
        (!punctuation &&
          (word.startMs - last.endMs >= 500 ||
            /[.!?…]$/u.test(last.text) ||
            (length >= 32 && /[,;:]$/u.test(last.text)) ||
            word.endMs - first.startMs > 4600 ||
            length + count + 1 > 74)))
    ) {
      cues.push({ startMs: first.startMs, endMs: last.endMs, words: pending });
      pending = [];
      length = 0;
    }
    pending.push(word);
    length += count + 1;
  }
  const first = pending[0];
  if (first) cues.push({ startMs: first.startMs, endMs: pending.at(-1)!.endMs, words: pending });
  return cues;
}

export function subtitleCueAt(cues: readonly SubtitleCue[], frame: number, fps: number) {
  return cues.find(
    ({ startMs, endMs }) =>
      frame >= subtitleFrame(startMs, fps) && frame < subtitleFrame(endMs, fps),
  );
}

export function subtitleWordActive(word: SubtitleWord, frame: number, fps: number) {
  return frame >= subtitleFrame(word.startMs, fps) && frame < subtitleFrame(word.endMs, fps);
}

export function projectSubtitleClips(project: Project) {
  return project.timeline.tracks
    .filter((track) => track.kind === 'subtitles' && !track.muted)
    .flatMap((track) =>
      track.clips.flatMap((clip) => {
        if (clip.hidden || clip.props.subtitles === undefined) return [];
        const subtitle = subtitleSchema.parse(clip.props.subtitles);
        return [{ clip, subtitle, cues: subtitleCues(subtitle.words) }];
      }),
    )
    .sort((a, b) => a.clip.start - b.clip.start);
}

function sidecarText(words: SubtitleWord[]): string {
  const full = subtitleText(words);
  if (Array.from(full).length <= 40 || words.length < 2) return full;
  let split = 1;
  let score = Infinity;
  for (let i = 1; i < words.length; i++) {
    const left = Array.from(subtitleText(words.slice(0, i))).length;
    const right = Array.from(subtitleText(words.slice(i))).length;
    const cost =
      Math.max(left, right) +
      Math.abs(left - right) * 0.15 +
      (/^[,.;:!?…]/u.test(words[i]!.text) ? 100 : 0) -
      (/[,;:]$/u.test(words[i - 1]!.text) ? 4 : 0);
    if (cost < score) {
      score = cost;
      split = i;
    }
  }
  return `${subtitleText(words.slice(0, split))}\n${subtitleText(words.slice(split))}`;
}

function timestamp(ms: number, separator: string): string {
  const pad = (value: number, digits = 2) => String(value).padStart(digits, '0');
  return (
    [
      pad(Math.floor(ms / 3600000)),
      pad(Math.floor(ms / 60000) % 60),
      pad(Math.floor(ms / 1000) % 60),
    ].join(':') +
    separator +
    pad(ms % 1000, 3)
  );
}

export function serializeSubtitles(project: Project, format: 'srt' | 'vtt'): string {
  const blocks = projectSubtitleClips(project).flatMap(({ clip, cues }) => {
    const offset = Math.round((clip.start * 1000) / project.timeline.fps);
    return cues.map((cue) => ({
      start: timestamp(offset + cue.startMs, format === 'srt' ? ',' : '.'),
      end: timestamp(offset + cue.endMs, format === 'srt' ? ',' : '.'),
      text: sidecarText(cue.words)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;'),
    }));
  });
  return (
    (format === 'vtt' ? 'WEBVTT\n\n' : '') +
    blocks
      .map(
        ({ start, end, text }, i) =>
          `${format === 'srt' ? `${i + 1}\n` : ''}${start} --> ${end}\n${text}\n\n`,
      )
      .join('')
  );
}

export const SAMPLE_SUBTITLE_WORDS: SubtitleWord[] = [
  { text: 'Một', startMs: 560, endMs: 815 },
  { text: 'ý tưởng', startMs: 815, endMs: 1284 },
  { text: 'có thể', startMs: 1284, endMs: 1769 },
  { text: 'bắt đầu', startMs: 1769, endMs: 2258 },
  { text: 'từ', startMs: 2258, endMs: 2471 },
  { text: '5 tỷ', spoken: 'năm tỷ', startMs: 2471, endMs: 3118 },
  { text: 'đồng.', startMs: 3118, endMs: 3514 },
  { text: 'Hãy', startMs: 4219, endMs: 4490 },
  { text: 'kể câu chuyện', startMs: 4490, endMs: 5266 },
  { text: 'của bạn', startMs: 5266, endMs: 5835 },
  { text: 'bằng', startMs: 5835, endMs: 6117 },
  { text: 'hình ảnh', startMs: 6117, endMs: 6649 },
  { text: 'và chuyển động.', startMs: 6649, endMs: 7725 },
];
