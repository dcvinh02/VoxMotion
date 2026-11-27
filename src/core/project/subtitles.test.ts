import { sceneRegions, sceneSafeRect } from './sceneTemplates';
import { describe, expect, it } from 'vitest';
import { createDemoProject } from './demo';
import { parseProject } from './migrate';
import {
  projectSubtitleClips,
  SAMPLE_SUBTITLE_WORDS,
  serializeSubtitles,
  subtitleCueAt,
  subtitleCues,
  subtitleFrame,
  subtitleSchema,
  subtitleText,
  subtitleWordActive,
} from './subtitles';

describe('subtitles', () => {
  it('uses natural pauses, groups punctuation, and preserves written words', () => {
    const cues = subtitleCues(SAMPLE_SUBTITLE_WORDS);
    expect(cues).toHaveLength(2);
    expect(subtitleText(cues[0]!.words)).toBe('Một ý tưởng có thể bắt đầu từ 5 tỷ đồng.');
    expect(
      subtitleText([
        { text: 'Chào', startMs: 0, endMs: 12 },
        { text: '!', startMs: 12, endMs: 20 },
      ]),
    ).toBe('Chào!');
    expect(subtitleCueAt(cues, 112, 30)).toBeUndefined();
  });

  it.each([24, 25, 30, 60, 120])(
    'highlights at %i fps within one frame of input boundaries',
    (fps) => {
      const cues = subtitleCues(SAMPLE_SUBTITLE_WORDS);
      for (const [i, word] of SAMPLE_SUBTITLE_WORDS.entries()) {
        const start = subtitleFrame(word.startMs, fps);
        const end = subtitleFrame(word.endMs, fps);
        expect(Math.abs(start - (word.startMs * fps) / 1000)).toBeLessThanOrEqual(1);
        expect(Math.abs(end - (word.endMs * fps) / 1000)).toBeLessThanOrEqual(1);
        expect(subtitleWordActive(word, start - 1, fps)).toBe(false);
        expect(subtitleWordActive(word, start, fps)).toBe(true);
        expect(subtitleWordActive(word, end, fps)).toBe(false);
        expect(subtitleCueAt(cues, start, fps)?.words).toContain(word);
        expect(
          SAMPLE_SUBTITLE_WORDS.filter((item) => subtitleWordActive(item, start, fps)),
        ).toEqual([SAMPLE_SUBTITLE_WORDS[i]]);
      }
    },
  );

  it('serializes original UTF-8 copy with rounded clip offset and standard timestamps', () => {
    const project = createDemoProject('9:16');
    const clip = projectSubtitleClips(project)[0]!.clip;
    clip.start = 1;
    clip.duration = 299;
    const checked = parseProject(project);
    const srt = serializeSubtitles(checked, 'srt');
    const vtt = serializeSubtitles(checked, 'vtt');
    expect(srt).toMatch(/^1\n00:00:00,593 --> 00:00:03,547\n/u);
    expect(vtt).toMatch(/^WEBVTT\n\n00:00:00\.593 --> 00:00:03\.547\n/u);
    for (const file of [srt, vtt]) {
      expect(file).toContain('5 tỷ');
      expect(file).not.toContain('năm tỷ');
      expect(file).toMatch(/\n\n$/u);
    }
    clip.hidden = true;
    expect(serializeSubtitles(project, 'srt')).toBe('');
    expect(serializeSubtitles(project, 'vtt')).toBe('WEBVTT\n\n');
  });

  it('rejects mixed or overlapping word timings and ranges extending past the clip', () => {
    expect(
      subtitleSchema.safeParse({
        words: [
          { text: 'một', startMs: 0, endMs: 500 },
          { text: 'hai', startMs: 400, endMs: 600 },
        ],
      }).success,
    ).toBe(false);
    const project = createDemoProject('9:16');
    const track = project.timeline.tracks.find(({ kind }) => kind === 'subtitles')!;
    const clip = track.clips[0]!;
    track.clips.push({ ...clip, id: 'overlap' });
    expect(() => parseProject(project)).toThrow(/must not overlap/u);
    track.clips.pop();
    clip.duration = 100;
    expect(() => parseProject(project)).toThrow(/extend past the clip/u);
  });
});

it('can reserve subtitle room for automatic scene layouts without changing the platform margins', () => {
  const safe = sceneSafeRect('9:16', 'auto');
  const bottom = safe.y + safe.h - 216;
  const layout = sceneRegions('9:16', 'stack', 'feed', bottom);
  expect(layout.content.y + layout.content.h).toBeCloseTo(bottom);
  expect(layout.safe.x).toBe(sceneSafeRect('9:16', 'feed').x);
});
